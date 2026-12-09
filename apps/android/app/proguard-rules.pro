# Keep kotlinx.serialization generated serializers and metadata. These rules are
# required for type-safe Navigation routes in release builds.
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**

-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}

-keep,includedescriptorclasses class com.swolo.**$$serializer { *; }
-keepclassmembers class com.swolo.** {
    *** Companion;
}
-keepclasseswithmembers class com.swolo.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# Retrofit interfaces are retained when the network layer lands in Phase 3.
-keepattributes Signature, Exceptions
-keep,allowobfuscation,allowshrinking interface retrofit2.Call
-keep,allowobfuscation,allowshrinking class retrofit2.Response
-keep,allowobfuscation,allowshrinking class kotlin.coroutines.Continuation
