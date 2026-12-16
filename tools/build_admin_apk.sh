#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ANDROID="$ROOT/android-admin"
BUILD="$ROOT/build/admin-apk"
DIST="$ROOT/dist"
VENDOR="$ROOT/tools/vendor"

ANDROID_JAR="/usr/lib/android-sdk/platforms/android-23/android.jar"
AAPT="$(command -v aapt)"
JAVAC="$(command -v javac)"
DX="/usr/lib/android-sdk/build-tools/debian/dx"
ZIPALIGN="$(command -v zipalign)"
CLANG="$(command -v clang)"
JAVAC_REAL="$(readlink -f "$JAVAC")"
JAVA_HOME="$(cd "$(dirname "$JAVAC_REAL")/.." && pwd)"
VERSION="1.45"
VERSION_CODE="145"
APK_NAME="jingji-dadan-admin-$VERSION.apk"
PACKAGE_PATH="com/dafeiyu/jingjidadan/admin"

if [[ ! -x "$DX" ]]; then
  echo "dx 不存在：$DX" >&2
  exit 1
fi
if [[ ! -x "$CLANG" ]]; then
  echo "clang 不存在：$CLANG" >&2
  exit 1
fi

GUARD_KEY="$ANDROID/signing/admin_guard.key"
mkdir -p "$ANDROID/signing"
if [[ ! -f "$GUARD_KEY" ]]; then
  python3 - "$GUARD_KEY" <<'PY'
import secrets
import sys
from pathlib import Path
path = Path(sys.argv[1])
path.write_text(secrets.token_hex(32), encoding="utf-8")
path.chmod(0o600)
PY
  echo "已生成 admin_guard.key；请同步部署到服务端 /data/admin_guard.key"
fi
if ! grep -q "android:versionCode=\"$VERSION_CODE\"" "$ANDROID/AndroidManifest.xml" \
  || ! grep -q "android:versionName=\"$VERSION\"" "$ANDROID/AndroidManifest.xml"; then
  echo "AndroidManifest.xml 版本号与构建脚本不一致：需要 versionCode=$VERSION_CODE、versionName=$VERSION" >&2
  exit 1
fi
if [[ ! "$(tr -d '[:space:]' < "$GUARD_KEY")" =~ ^[0-9a-fA-F]{64}$ ]]; then
  echo "admin_guard.key 必须是 64 位十六进制" >&2
  exit 1
fi

rm -rf "$BUILD"
mkdir -p "$BUILD/gen" "$BUILD/classes" "$BUILD/guard" \
  "$BUILD/lib/arm64-v8a" "$BUILD/lib/armeabi-v7a" "$DIST"
mkdir -p "$ANDROID/res"
python3 "$ROOT/tools/make_admin_icons.py" >/dev/null

KEY_PEM="$ROOT/android/signing/release-key.pem"
KEY_PK8="$ROOT/android/signing/release-key.pk8"
CERT="$ROOT/android/signing/release-cert.pem"

if [[ ! -f "$KEY_PK8" || ! -f "$CERT" ]]; then
  openssl req -x509 -newkey rsa:2048 -nodes \
    -keyout "$KEY_PEM" -out "$CERT" \
    -days 10000 -sha256 \
    -subj "/CN=Jingji Dadan/O=Personal/C=CN" >/dev/null 2>&1
  openssl pkcs8 -topk8 -nocrypt -in "$KEY_PEM" -outform DER -out "$KEY_PK8"
  chmod 600 "$KEY_PEM" "$KEY_PK8"
fi

echo "[1/7] 生成管理端原生证明密钥并编译 libguard.so"
python3 - "$GUARD_KEY" "$BUILD/guard/guard_key.h" <<'PY'
import secrets
import sys
from pathlib import Path
key_path, header_path = Path(sys.argv[1]), Path(sys.argv[2])
key = bytes.fromhex(key_path.read_text(encoding="utf-8").strip())
mask = secrets.randbelow(250) + 1
encoded = ", ".join("0x%02x" % (value ^ mask) for value in key)
header_path.write_text(
    "#ifndef JINGJI_GUARD_KEY_H\n"
    "#define JINGJI_GUARD_KEY_H\n"
    "typedef unsigned char jingji_u8;\n"
    "static const jingji_u8 GUARD_KEY_ENCODED[32] = { " + encoded + " };\n"
    "#define GUARD_KEY_MASK 0x%02x\n"
    "#endif\n" % mask,
    encoding="utf-8",
)
PY
build_guard() {
  local abi="$1"
  local target="$2"
  local output="$3"
  "$CLANG" --target="$target" -shared -fPIC -nostdlib -O2 -s \
    -fno-builtin -fno-stack-protector -ffreestanding -fvisibility=hidden \
    -I"$JAVA_HOME/include" -I"$JAVA_HOME/include/linux" -I"$ANDROID/jni" -I"$BUILD/guard" \
    -Wl,-soname,libguard.so -Wl,-z,noexecstack -Wl,-z,defs \
    -Wl,-z,max-page-size=16384 -Wl,--build-id=sha1 \
    -o "$output" "$ANDROID/jni/guard.c"
  if readelf -d "$output" | grep -q NEEDED; then
    echo "$abi libguard.so 不应依赖外部动态库" >&2
    exit 1
  fi
  if nm -D --undefined-only "$output" | grep -q " U "; then
    echo "$abi libguard.so 不应引用未解析的外部符号" >&2
    nm -D --undefined-only "$output" >&2
    exit 1
  fi
  if ! nm -D "$output" | grep -q "Java_com_dafeiyu_jingjidadan_admin_AdminGuard_nativeProof"; then
    echo "$abi libguard.so 缺少 nativeProof 导出" >&2
    exit 1
  fi
}
build_guard arm64-v8a aarch64-linux-android23 "$BUILD/lib/arm64-v8a/libguard.so"
build_guard armeabi-v7a armv7a-linux-androideabi23 "$BUILD/lib/armeabi-v7a/libguard.so"

echo "[2/7] aapt 打包管理端资源"
"$AAPT" package -f -m \
  -J "$BUILD/gen" \
  -M "$ANDROID/AndroidManifest.xml" \
  -S "$ANDROID/res" \
  -I "$ANDROID_JAR" \
  -F "$BUILD/base.apk"

echo "[3/7] 编译 Java"
"$JAVAC" -proc:none -encoding UTF-8 -source 8 -target 8 \
  -bootclasspath "$ANDROID_JAR" \
  -classpath "$ANDROID_JAR" \
  -d "$BUILD/classes" \
  "$BUILD/gen/$PACKAGE_PATH/R.java" \
  "$ANDROID/src/$PACKAGE_PATH/AdminGuard.java" \
  "$ANDROID/src/$PACKAGE_PATH/MainActivity.java"

echo "[4/7] 生成 classes.dex"
"$DX" --dex --output="$BUILD/classes.dex" "$BUILD/classes"

echo "[5/7] 合并 APK（加入 libguard.so）"
python3 - "$BUILD/base.apk" "$BUILD/unsigned.apk" "$BUILD/classes.dex" \
  "$BUILD/lib/arm64-v8a/libguard.so" "$BUILD/lib/armeabi-v7a/libguard.so" <<'PY'
import os
import sys
import zipfile

base, out, dex = sys.argv[1], sys.argv[2], sys.argv[3]
guards = sys.argv[4:]
with zipfile.ZipFile(base, "r") as zin, zipfile.ZipFile(out, "w") as zout:
    for info in zin.infolist():
        data = zin.read(info.filename)
        zi = zipfile.ZipInfo(info.filename, date_time=info.date_time)
        zi.compress_type = info.compress_type
        zi.external_attr = info.external_attr
        zi.internal_attr = info.internal_attr
        zi.create_system = info.create_system
        zi.flag_bits = info.flag_bits
        zout.writestr(zi, data)
    with open(dex, "rb") as handle:
        dex_data = handle.read()
    zi = zipfile.ZipInfo("classes.dex", date_time=(2024, 1, 1, 0, 0, 0))
    zi.compress_type = zipfile.ZIP_DEFLATED
    zi.external_attr = 0o644 << 16
    zi.create_system = 3
    zout.writestr(zi, dex_data)
    for guard in guards:
        with open(guard, "rb") as handle:
            guard_data = handle.read()
        abi = os.path.basename(os.path.dirname(guard))
        zi = zipfile.ZipInfo("lib/%s/libguard.so" % abi, date_time=(2024, 1, 1, 0, 0, 0))
        zi.compress_type = zipfile.ZIP_STORED
        zi.external_attr = 0o644 << 16
        zi.create_system = 3
        zout.writestr(zi, guard_data)
PY

echo "[6/7] 对齐"
"$ZIPALIGN" -f -p 4 "$BUILD/unsigned.apk" "$BUILD/aligned.apk"

echo "[7/7] 签名并校验"
java -Xmx512m -cp "$VENDOR/apksigner.jar:$VENDOR/apksig.jar" \
  com.android.apksigner.ApkSignerTool sign \
  --key "$KEY_PK8" \
  --cert "$CERT" \
  --min-sdk-version 23 \
  --out "$BUILD/$APK_NAME" \
  "$BUILD/aligned.apk"

java -Xmx512m -cp "$VENDOR/apksigner.jar:$VENDOR/apksig.jar" \
  com.android.apksigner.ApkSignerTool verify \
  --verbose --print-certs \
  "$BUILD/$APK_NAME" > "$BUILD/verify.txt"

cp "$BUILD/$APK_NAME" "$DIST/$APK_NAME"
echo "输出：$DIST/$APK_NAME"
grep -E "Verified using|Verifies|Signer #1 certificate DN|Signer #1 certificate SHA-256 digest" "$BUILD/verify.txt" || true
