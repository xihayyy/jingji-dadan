package com.dafeiyu.jingjidadan.admin;

/** 管理端原生启动证明桥。类名和方法名必须与 jni/guard.c 保持一致。 */
final class AdminGuard {
    static {
        System.loadLibrary("guard");
    }

    private AdminGuard() {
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
