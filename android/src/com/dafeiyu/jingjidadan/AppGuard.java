package com.dafeiyu.jingjidadan;

/**
 * 原生启动证明桥。nativeProof 返回 "apkSha256|hmacProof"。
 * 类名和方法名必须保留，否则 JNI 找不到实现；构建时由 R8 keep 规则保护。
 */
final class AppGuard {
    static {
        System.loadLibrary("guard");
    }

    private AppGuard() {
    }

    static native String nativeProof(
            String apkPath,
            String challengeId,
            String challenge,
            String deviceId,
            String packageName,
            int versionCode,
            String certSha256);
}
