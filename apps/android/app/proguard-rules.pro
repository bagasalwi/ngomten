# kotlinx.serialization: keep generated serializers of the API models.
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**
-keepclassmembers class com.ngomten.app.data.** {
    *** Companion;
}
-keepclasseswithmembers class com.ngomten.app.data.** {
    kotlinx.serialization.KSerializer serializer(...);
}
# Retrofit interfaces are read by reflection.
-keep,allowobfuscation interface com.ngomten.app.data.NgomtenApi
-keep,allowobfuscation,allowshrinking class kotlin.coroutines.Continuation
