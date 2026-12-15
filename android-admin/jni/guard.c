/*
 * 玉城管理端原生启动证明。
 *
 * 服务端要求证明：
 *   HMAC-SHA256(key,
 *     challengeId|challenge|deviceId|packageName|versionCode|apkSha256|certSha256)
 *
 * APK 的 SHA-256 由这里直接读取 sourceDir 计算；签名证书 SHA-256 由 Java 侧
 * 从 PackageManager 读取后传入。密钥只以混淆字节形式存在于本库中，不在 DEX
 * 或资源中出现。
 */
#include <jni.h>
#include "guard_key.h"

typedef unsigned char u8;
typedef unsigned int u32;
typedef unsigned long long u64;
typedef unsigned long usize;

#if defined(__aarch64__) || defined(__arm__)
#else
#error "libguard.so 只能为 arm64 或 armv7 构建"
#endif

/*
 * 直接走 Linux 系统调用，不引用 libc 符号。
 *
 * 本库刻意不声明 DT_NEEDED：如果直接调用 open/read/close 而没有 libc
 * 依赖，Android 链接器在 BIND_NOW 下可能找不到这些符号，表现为
 * System.loadLibrary 失败（页面提示“原生完整性校验不可用”）。
 * syscall 号在 arm64 / armv7 Linux/Android 上按 ABI 分别定义。
 */
#if defined(__aarch64__)
#define GUARD_SYS_OPENAT 56
#define GUARD_SYS_CLOSE 57
#define GUARD_SYS_READ 63
#elif defined(__arm__)
#define GUARD_SYS_OPENAT 322
#define GUARD_SYS_CLOSE 6
#define GUARD_SYS_READ 3
#endif
#define GUARD_AT_FDCWD (-100)
#define GUARD_O_RDONLY 0

static long guard_syscall(long number, long arg0, long arg1, long arg2, long arg3) {
#if defined(__aarch64__)
    register long x8 __asm__("x8") = number;
    register long x0 __asm__("x0") = arg0;
    register long x1 __asm__("x1") = arg1;
    register long x2 __asm__("x2") = arg2;
    register long x3 __asm__("x3") = arg3;
    __asm__ volatile(
            "svc #0"
            : "+r"(x0)
            : "r"(x8), "r"(x1), "r"(x2), "r"(x3)
            : "memory");
    return x0;
#elif defined(__arm__)
    register long r7 __asm__("r7") = number;
    register long r0 __asm__("r0") = arg0;
    register long r1 __asm__("r1") = arg1;
    register long r2 __asm__("r2") = arg2;
    register long r3 __asm__("r3") = arg3;
    __asm__ volatile(
            "svc #0"
            : "+r"(r0)
            : "r"(r7), "r"(r1), "r"(r2), "r"(r3)
            : "memory");
    return r0;
#endif
}

#define GUARD_KEY_LEN 32
#define FIELD_MAX 512

static void guard_memcpy(void *dst, const void *src, usize len) {
    u8 *d = (u8 *) dst;
    const u8 *s = (const u8 *) src;
    usize i;
    for (i = 0; i < len; i++) d[i] = s[i];
}

static void guard_memset(void *dst, int value, usize len) {
    u8 *d = (u8 *) dst;
    usize i;
    for (i = 0; i < len; i++) d[i] = (u8) value;
}

static usize guard_strlen(const char *text) {
    usize n = 0;
    if (!text) return 0;
    while (text[n]) n++;
    return n;
}

static const u32 SHA_K[64] = {
    0x428a2f98u, 0x71374491u, 0xb5c0fbcfu, 0xe9b5dba5u,
    0x3956c25bu, 0x59f111f1u, 0x923f82a4u, 0xab1c5ed5u,
    0xd807aa98u, 0x12835b01u, 0x243185beu, 0x550c7dc3u,
    0x72be5d74u, 0x80deb1feu, 0x9bdc06a7u, 0xc19bf174u,
    0xe49b69c1u, 0xefbe4786u, 0x0fc19dc6u, 0x240ca1ccu,
    0x2de92c6fu, 0x4a7484aau, 0x5cb0a9dcu, 0x76f988dau,
    0x983e5152u, 0xa831c66du, 0xb00327c8u, 0xbf597fc7u,
    0xc6e00bf3u, 0xd5a79147u, 0x06ca6351u, 0x14292967u,
    0x27b70a85u, 0x2e1b2138u, 0x4d2c6dfcu, 0x53380d13u,
    0x650a7354u, 0x766a0abbu, 0x81c2c92eu, 0x92722c85u,
    0xa2bfe8a1u, 0xa81a664bu, 0xc24b8b70u, 0xc76c51a3u,
    0xd192e819u, 0xd6990624u, 0xf40e3585u, 0x106aa070u,
    0x19a4c116u, 0x1e376c08u, 0x2748774cu, 0x34b0bcb5u,
    0x391c0cb3u, 0x4ed8aa4au, 0x5b9cca4fu, 0x682e6ff3u,
    0x748f82eeu, 0x78a5636fu, 0x84c87814u, 0x8cc70208u,
    0x90befffau, 0xa4506cebu, 0xbef9a3f7u, 0xc67178f2u
};

typedef struct {
    u32 state[8];
    u64 bit_count;
    u8 block[64];
    u32 block_len;
} sha256_ctx;

static u32 rotr32(u32 value, u32 bits) {
    return (value >> bits) | (value << (32 - bits));
}

static void sha256_block(sha256_ctx *ctx, const u8 *block) {
    u32 w[64];
    u32 a, b, c, d, e, f, g, h;
    u32 i;
    for (i = 0; i < 16; i++) {
        w[i] = ((u32) block[i * 4] << 24) |
               ((u32) block[i * 4 + 1] << 16) |
               ((u32) block[i * 4 + 2] << 8) |
               ((u32) block[i * 4 + 3]);
    }
    for (i = 16; i < 64; i++) {
        u32 s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >> 3);
        u32 s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >> 10);
        w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }
    a = ctx->state[0]; b = ctx->state[1]; c = ctx->state[2]; d = ctx->state[3];
    e = ctx->state[4]; f = ctx->state[5]; g = ctx->state[6]; h = ctx->state[7];
    for (i = 0; i < 64; i++) {
        u32 s1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
        u32 ch = (e & f) ^ ((~e) & g);
        u32 temp1 = h + s1 + ch + SHA_K[i] + w[i];
        u32 s0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
        u32 maj = (a & b) ^ (a & c) ^ (b & c);
        u32 temp2 = s0 + maj;
        h = g; g = f; f = e; e = d + temp1;
        d = c; c = b; b = a; a = temp1 + temp2;
    }
    ctx->state[0] += a; ctx->state[1] += b; ctx->state[2] += c; ctx->state[3] += d;
    ctx->state[4] += e; ctx->state[5] += f; ctx->state[6] += g; ctx->state[7] += h;
}

static void sha256_init(sha256_ctx *ctx) {
    ctx->state[0] = 0x6a09e667u; ctx->state[1] = 0xbb67ae85u;
    ctx->state[2] = 0x3c6ef372u; ctx->state[3] = 0xa54ff53au;
    ctx->state[4] = 0x510e527fu; ctx->state[5] = 0x9b05688cu;
    ctx->state[6] = 0x1f83d9abu; ctx->state[7] = 0x5be0cd19u;
    ctx->bit_count = 0;
    ctx->block_len = 0;
}

static void sha256_update(sha256_ctx *ctx, const u8 *data, usize len) {
    usize i = 0;
    ctx->bit_count += ((u64) len) * 8u;
    if (ctx->block_len > 0) {
        while (i < len && ctx->block_len < 64) {
            ctx->block[ctx->block_len++] = data[i++];
        }
        if (ctx->block_len == 64) {
            sha256_block(ctx, ctx->block);
            ctx->block_len = 0;
        }
    }
    while (i + 64 <= len) {
        sha256_block(ctx, data + i);
        i += 64;
    }
    while (i < len) ctx->block[ctx->block_len++] = data[i++];
}

static void sha256_final(sha256_ctx *ctx, u8 out[32]) {
    u8 pad[72];
    u32 pad_len;
    u64 bits = ctx->bit_count;
    guard_memset(pad, 0, sizeof(pad));
    pad[0] = 0x80;
    pad_len = (ctx->block_len < 56) ? (56 - ctx->block_len) : (120 - ctx->block_len);
    sha256_update(ctx, pad, pad_len);
    pad[0] = (u8) (bits >> 56); pad[1] = (u8) (bits >> 48);
    pad[2] = (u8) (bits >> 40); pad[3] = (u8) (bits >> 32);
    pad[4] = (u8) (bits >> 24); pad[5] = (u8) (bits >> 16);
    pad[6] = (u8) (bits >> 8); pad[7] = (u8) bits;
    sha256_update(ctx, pad, 8);
    for (u32 i = 0; i < 8; i++) {
        out[i * 4] = (u8) (ctx->state[i] >> 24);
        out[i * 4 + 1] = (u8) (ctx->state[i] >> 16);
        out[i * 4 + 2] = (u8) (ctx->state[i] >> 8);
        out[i * 4 + 3] = (u8) ctx->state[i];
    }
}

static void guard_hex(const u8 *raw, usize len, char *out) {
    static const char HEX[] = "0123456789abcdef";
    usize i;
    for (i = 0; i < len; i++) {
        out[i * 2] = HEX[(raw[i] >> 4) & 15];
        out[i * 2 + 1] = HEX[raw[i] & 15];
    }
    out[len * 2] = 0;
}

static int sha256_file(const char *path, u8 out[32]) {
    long fd;
    long count;
    u8 buffer[8192];
    sha256_ctx ctx;
    if (!path || !path[0]) return 0;
    fd = guard_syscall(GUARD_SYS_OPENAT, GUARD_AT_FDCWD,
                       (long) (usize) path, GUARD_O_RDONLY, 0);
    if (fd < 0) return 0;
    sha256_init(&ctx);
    while ((count = guard_syscall(GUARD_SYS_READ, fd,
                                  (long) (usize) buffer, sizeof(buffer), 0)) > 0) {
        sha256_update(&ctx, buffer, (usize) count);
    }
    guard_syscall(GUARD_SYS_CLOSE, fd, 0, 0, 0);
    if (count < 0) return 0;
    sha256_final(&ctx, out);
    return 1;
}

static void hmac_sha256(const u8 *key, usize key_len, const u8 *data, usize data_len, u8 out[32]) {
    u8 key_block[64];
    u8 inner[32];
    sha256_ctx ctx;
    usize i;
    guard_memset(key_block, 0, sizeof(key_block));
    if (key_len > 64) {
        sha256_ctx key_ctx;
        sha256_init(&key_ctx);
        sha256_update(&key_ctx, key, key_len);
        sha256_final(&key_ctx, inner);
        guard_memcpy(key_block, inner, 32);
    } else {
        guard_memcpy(key_block, key, key_len);
    }
    for (i = 0; i < 64; i++) key_block[i] ^= 0x36;
    sha256_init(&ctx);
    sha256_update(&ctx, key_block, 64);
    sha256_update(&ctx, data, data_len);
    sha256_final(&ctx, inner);
    for (i = 0; i < 64; i++) key_block[i] ^= 0x36 ^ 0x5c;
    sha256_init(&ctx);
    sha256_update(&ctx, key_block, 64);
    sha256_update(&ctx, inner, 32);
    sha256_final(&ctx, out);
}

static int copy_jstring(JNIEnv *env, jstring value, char *out, usize capacity) {
    const char *chars;
    usize length;
    if (!value) return 0;
    chars = (*env)->GetStringUTFChars(env, value, 0);
    if (!chars) return 0;
    length = guard_strlen(chars);
    if (length == 0 || length >= capacity) {
        (*env)->ReleaseStringUTFChars(env, value, chars);
        return 0;
    }
    guard_memcpy(out, chars, length);
    out[length] = 0;
    (*env)->ReleaseStringUTFChars(env, value, chars);
    return 1;
}

static usize append_text(char *dst, usize position, usize capacity, const char *text) {
    usize length = guard_strlen(text);
    usize i;
    for (i = 0; i < length && position < capacity - 1; i++) dst[position++] = text[i];
    return position;
}

static usize append_uint(char *dst, usize position, usize capacity, unsigned int value) {
    char digits[16];
    usize count = 0;
    do {
        digits[count++] = (char) ('0' + (value % 10u));
        value /= 10u;
    } while (value > 0 && count < sizeof(digits));
    while (count > 0 && position < capacity - 1) dst[position++] = digits[--count];
    return position;
}

JNIEXPORT jstring JNICALL
Java_com_dafeiyu_jingjidadan_admin_AdminGuard_nativeProof(
        JNIEnv *env, jclass clazz, jstring j_apk_path, jstring j_challenge_id,
        jstring j_challenge, jstring j_device_id, jstring j_package_name,
        jint version_code, jstring j_cert_sha256) {
    char apk_path[FIELD_MAX];
    char challenge_id[FIELD_MAX];
    char challenge[FIELD_MAX];
    char device_id[FIELD_MAX];
    char package_name[FIELD_MAX];
    char cert_sha256[FIELD_MAX];
    char message[2048];
    char apk_sha[65];
    char proof_hex[65];
    char result[140];
    u8 key[GUARD_KEY_LEN];
    u8 apk_raw[32];
    u8 proof_raw[32];
    usize pos = 0;
    u32 i;
    (void) clazz;

    if (!copy_jstring(env, j_apk_path, apk_path, sizeof(apk_path)) ||
        !copy_jstring(env, j_challenge_id, challenge_id, sizeof(challenge_id)) ||
        !copy_jstring(env, j_challenge, challenge, sizeof(challenge)) ||
        !copy_jstring(env, j_device_id, device_id, sizeof(device_id)) ||
        !copy_jstring(env, j_package_name, package_name, sizeof(package_name)) ||
        !copy_jstring(env, j_cert_sha256, cert_sha256, sizeof(cert_sha256))) {
        return 0;
    }

    for (i = 0; i < GUARD_KEY_LEN; i++) {
        key[i] = GUARD_KEY_ENCODED[i] ^ GUARD_KEY_MASK;
    }

    if (!sha256_file(apk_path, apk_raw)) return 0;
    guard_hex(apk_raw, 32, apk_sha);

    pos = append_text(message, pos, sizeof(message), challenge_id);
    message[pos++] = '|';
    pos = append_text(message, pos, sizeof(message), challenge);
    message[pos++] = '|';
    pos = append_text(message, pos, sizeof(message), device_id);
    message[pos++] = '|';
    pos = append_text(message, pos, sizeof(message), package_name);
    message[pos++] = '|';
    pos = append_uint(message, pos, sizeof(message), (unsigned int) version_code);
    message[pos++] = '|';
    pos = append_text(message, pos, sizeof(message), apk_sha);
    message[pos++] = '|';
    pos = append_text(message, pos, sizeof(message), cert_sha256);
    message[pos] = 0;

    hmac_sha256(key, GUARD_KEY_LEN, (const u8 *) message, pos, proof_raw);
    guard_hex(proof_raw, 32, proof_hex);
    guard_memcpy(result, apk_sha, 64);
    result[64] = '|';
    guard_memcpy(result + 65, proof_hex, 64);
    result[129] = 0;
    return (*env)->NewStringUTF(env, result);
}
