import com.android.build.api.dsl.LibraryExtension
import org.gradle.api.JavaVersion
import org.jetbrains.kotlin.gradle.dsl.KotlinAndroidProjectExtension

plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
}

extensions.configure<LibraryExtension> {
    compileSdk = 36

    defaultConfig {
        minSdk = 26
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        buildConfig = false
    }

    // Libraries expose the same closed-test variant as the app. Without it Gradle
    // cannot resolve :app's closedTest dependency graph, because Android does not
    // select a release library variant for a custom app build type automatically.
    buildTypes {
        create("closedTest") {
            initWith(getByName("release"))
            matchingFallbacks += listOf("release")
        }
    }

    testOptions {
        unitTests.all {
            it.useJUnitPlatform()
        }
    }
}

extensions.configure<KotlinAndroidProjectExtension> {
    jvmToolchain(17)
}
