# Rules for the instrumented test APK only (debug build type, testProguardFiles).
# Error Prone annotations in the AndroidX test libraries reference javax.lang.model,
# which does not exist on Android. Nothing calls it at runtime.
-dontwarn javax.lang.model.element.Modifier
