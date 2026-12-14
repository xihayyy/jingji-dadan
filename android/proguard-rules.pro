# 保留入口 Activity 与原生证明类（JNI 依赖固定类名/方法名）
-keep class com.dafeiyu.jingjidadan.MainActivity { *; }
-keep class com.dafeiyu.jingjidadan.AppGuard { *; }

# WebView JavaScript 桥依赖注解与原始方法名
-keepattributes *Annotation*
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# 保留 native 方法名
-keepclasseswithmembernames class * {
    native <methods>;
}
