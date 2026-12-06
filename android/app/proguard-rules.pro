# Keep Capacitor core bridge, WebView interfaces, and plugins intact if R8/ProGuard is enabled
-keep class com.getcapacitor.** { *; }
-keep class net.maiterial.app.** { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes *Annotation*,Signature,SourceFile,LineNumberTable
