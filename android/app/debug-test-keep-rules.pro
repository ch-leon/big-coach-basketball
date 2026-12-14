# Debug build type only (#1481): keep the libraries the instrumented test APK loads
# from the app APK at runtime.
#
# The test APK leaves out any library that is also on the app's runtime classpath and
# expects to find it in the app APK. Debug shrinks with R8 (build.gradle, #89), which
# strips whatever the app itself doesn't use, so the AndroidX test runner then fails
# before any test runs (NoClassDefFoundError: kotlin/LazyKt in TestDirCalculator).
# Release does not use this file.

# Kotlin stdlib: androidx.test runner/monitor/core and ext-junit are written in Kotlin.
-keep class kotlin.** { *; }
-dontwarn kotlin.**

# androidx.test.core (ActivityScenario) and the launch test itself use Lifecycle.State;
# the app pulls lifecycle in through appcompat.
-keep class androidx.lifecycle.** { *; }

# androidx.test monitor/runner trace through androidx.tracing and return
# ListenableFutures built on concurrent-futures; both reach the app through androidx.core.
-keep class androidx.tracing.** { *; }
-keep class androidx.concurrent.futures.** { *; }
-keep class com.google.common.util.concurrent.ListenableFuture { *; }
