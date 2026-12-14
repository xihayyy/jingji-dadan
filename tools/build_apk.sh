#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ANDROID="$ROOT/android"
APP="$ROOT/app"
BUILD="$ROOT/build/apk"
DIST="$ROOT/dist"
VENDOR="$ROOT/tools/vendor"
VERSION="1.6.0"
APK_NAME="jingji-dadan-$VERSION.apk"

ANDROID_JAR="/usr/lib/android-sdk/platforms/android-23/android.jar"
AAPT="$(command -v aapt)"
JAVAC="$(command -v javac)"
DX="/usr/lib/android-sdk/build-tools/debian/dx"
ZIPALIGN="$(command -v zipalign)"

if [[ ! -x "$DX" ]]; then
  echo "dx 不存在：$DX" >&2
  exit 1
fi

rm -rf "$BUILD"
mkdir -p "$BUILD/gen" "$BUILD/classes" "$BUILD/assets" "$DIST" "$ANDROID/signing"
cp "$APP/index.html" "$APP/style.css" "$APP/logic.js" "$APP/app.js" "$BUILD/assets/"
for extra in open.html manifest.webmanifest icon-192.png icon-512.png apple-touch-icon.png robots.txt; do
  if [[ -f "$APP/$extra" ]]; then cp "$APP/$extra" "$BUILD/assets/"; fi
done

KEY_PEM="$ANDROID/signing/release-key.pem"
KEY_PK8="$ANDROID/signing/release-key.pk8"
CERT="$ANDROID/signing/release-cert.pem"

if [[ ! -f "$KEY_PK8" || ! -f "$CERT" ]]; then
  openssl req -x509 -newkey rsa:2048 -nodes \
    -keyout "$KEY_PEM" -out "$CERT" \
    -days 10000 -sha256 \
    -subj "/CN=Jingji Dadan/O=Personal/C=CN" >/dev/null 2>&1
  openssl pkcs8 -topk8 -nocrypt -in "$KEY_PEM" -outform DER -out "$KEY_PK8"
  chmod 600 "$KEY_PEM" "$KEY_PK8"
fi

echo "[1/6] aapt 打包资源与 assets"
"$AAPT" package -f -m \
  -J "$BUILD/gen" \
  -M "$ANDROID/AndroidManifest.xml" \
  -S "$ANDROID/res" \
  -A "$BUILD/assets" \
  -I "$ANDROID_JAR" \
  -F "$BUILD/base.apk"

echo "[2/6] 编译 Java"
"$JAVAC" -proc:none -encoding UTF-8 -source 8 -target 8 \
  -bootclasspath "$ANDROID_JAR" \
  -classpath "$ANDROID_JAR" \
  -d "$BUILD/classes" \
  "$BUILD/gen/com/dafeiyu/jingjidadan/R.java" \
  "$ANDROID/src/com/dafeiyu/jingjidadan/MainActivity.java"

echo "[3/6] 生成 classes.dex"
"$DX" --dex --output="$BUILD/classes.dex" "$BUILD/classes"

echo "[4/6] 合并 APK（保持条目压缩方式）"
python3 - "$BUILD/base.apk" "$BUILD/unsigned.apk" "$BUILD/classes.dex" <<'PY'
import sys
import zipfile

base, out, dex = sys.argv[1], sys.argv[2], sys.argv[3]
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
PY

echo "[5/6] 对齐"
"$ZIPALIGN" -f -p 4 "$BUILD/unsigned.apk" "$BUILD/aligned.apk"

echo "[6/6] 签名并校验"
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
