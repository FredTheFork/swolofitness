plugins {
    id("swolo.android.application")
    id("swolo.android.compose")
    id("swolo.android.hilt")
    id("swolo.android.serialization")
}

fun quoted(value: String): String =
    "\"${value.replace("\\", "\\\\").replace("\"", "\\\"")}\""

// TEMPORARY test facility: debug builds answer every API call inside the app,
// so the project runs in Android Studio with no server. Set
// -Pswolo.demoMode=false to talk to the real backend from a debug build.
val demoMode = providers.gradleProperty("swolo.demoMode").getOrElse("true").toBoolean()
val debugApiBaseUrl = providers.gradleProperty("swolo.debugApiBaseUrl")
    .getOrElse("http://10.0.2.2:3000")
val debugRealtimeUrl = providers.gradleProperty("swolo.debugRealtimeUrl")
    .getOrElse("ws://10.0.2.2:3001")
val closedTestApiBaseUrl = providers.gradleProperty("swolo.closedTestApiBaseUrl")
    .getOrElse("https://api.closedtest.invalid")
val closedTestRealtimeUrl = providers.gradleProperty("swolo.closedTestRealtimeUrl")
    .getOrElse("wss://api.closedtest.invalid")
val productionApiBaseUrl = providers.gradleProperty("swolo.productionApiBaseUrl")
    .getOrElse("https://api.invalid")
val productionRealtimeUrl = providers.gradleProperty("swolo.productionRealtimeUrl")
    .getOrElse("wss://api.invalid")
val mapStylePath = "/v1/map/style.json"
val firebaseApplicationId = providers.gradleProperty("swolo.firebaseApplicationId").getOrElse("")
val firebaseApiKey = providers.gradleProperty("swolo.firebaseApiKey").getOrElse("")
val firebaseProjectId = providers.gradleProperty("swolo.firebaseProjectId").getOrElse("")
val firebaseSenderId = providers.gradleProperty("swolo.firebaseSenderId").getOrElse("")
val firebaseStorageBucket = providers.gradleProperty("swolo.firebaseStorageBucket").getOrElse("")
val releaseStoreFile = providers.gradleProperty("swolo.releaseStoreFile").orNull
val releaseStorePassword = providers.gradleProperty("swolo.releaseStorePassword").orNull
val releaseKeyAlias = providers.gradleProperty("swolo.releaseKeyAlias").orNull
val releaseKeyPassword = providers.gradleProperty("swolo.releaseKeyPassword").orNull
val releaseSigningAvailable = listOf(
    releaseStoreFile,
    releaseStorePassword,
    releaseKeyAlias,
    releaseKeyPassword,
).all { !it.isNullOrBlank() }

android {
    signingConfigs {
        if (releaseSigningAvailable) {
            create("release") {
                storeFile = file(releaseStoreFile!!)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }
    namespace = "com.swolo.app"

    defaultConfig {
        applicationId = "com.swolo.app"
        versionCode = 1
        versionName = "0.1.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables.useSupportLibrary = true
        // Values come from the release owner's Firebase project. Empty values
        // leave push disabled; no Google service credential is committed.
        buildConfigField("String", "FIREBASE_APPLICATION_ID", quoted(firebaseApplicationId))
        buildConfigField("String", "FIREBASE_API_KEY", quoted(firebaseApiKey))
        buildConfigField("String", "FIREBASE_PROJECT_ID", quoted(firebaseProjectId))
        buildConfigField("String", "FIREBASE_SENDER_ID", quoted(firebaseSenderId))
        buildConfigField("String", "FIREBASE_STORAGE_BUCKET", quoted(firebaseStorageBucket))
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
            buildConfigField("String", "API_BASE_URL", quoted(debugApiBaseUrl))
            buildConfigField("String", "REALTIME_URL", quoted(debugRealtimeUrl))
            buildConfigField("String", "MAP_STYLE_URL", quoted(debugApiBaseUrl + mapStylePath))
            buildConfigField("boolean", "DEMO_MODE", demoMode.toString())
        }

        create("closedTest") {
            initWith(getByName("debug"))
            isDebuggable = false
            applicationIdSuffix = ".closedtest"
            versionNameSuffix = "-closedtest"
            // Phase 2 has no release keystore. 18A replaces this with a locally held
            // signing key; Play upload signing waits for 18B. No key is committed.
            signingConfig = signingConfigs.getByName("debug")
            buildConfigField("String", "API_BASE_URL", quoted(closedTestApiBaseUrl))
            buildConfigField("String", "REALTIME_URL", quoted(closedTestRealtimeUrl))
            buildConfigField("String", "MAP_STYLE_URL", quoted(closedTestApiBaseUrl + mapStylePath))
            // TEST MODE never exists outside debug.
            buildConfigField("boolean", "DEMO_MODE", "false")
        }

        release {
            // The upload key is supplied by the release owner through Gradle
            // properties or CI secrets; it is never committed. Without it the
            // bundle remains unsigned and cannot be uploaded.
            signingConfig = signingConfigs.findByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            buildConfigField("String", "API_BASE_URL", quoted(productionApiBaseUrl))
            buildConfigField("String", "REALTIME_URL", quoted(productionRealtimeUrl))
            buildConfigField("String", "MAP_STYLE_URL", quoted(productionApiBaseUrl + mapStylePath))
            buildConfigField("boolean", "DEMO_MODE", "false")
        }
    }

    testOptions {
        unitTests.all {
            it.useJUnitPlatform()
        }
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation(project(":core:common"))
    implementation(project(":core:model"))
    implementation(project(":core:navigation"))
    implementation(project(":core:ui"))
    implementation(project(":core:network"))

    // Phase 2 registers the feature modules so their boundaries are compiled and
    // checked now. Feature screens are added in the phases that own them.
    implementation(project(":feature:auth"))
    implementation(project(":feature:onboarding"))
    implementation(project(":feature:profile"))
    implementation(project(":feature:settings"))
    implementation(project(":feature:safety"))
    implementation(project(":feature:venues"))
    implementation(project(":feature:discover"))
    implementation(project(":feature:communities"))
    implementation(project(":feature:events"))
    implementation(project(":feature:messages"))
    implementation(project(":feature:feed"))
    implementation(project(":feature:checkins"))
    implementation(project(":feature:moments"))
    implementation(project(":feature:trainers"))
    implementation(project(":feature:billing"))

    implementation(libs.firebase.messaging)
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.navigation.compose)
    implementation(libs.androidx.hilt.navigation.compose)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.okhttp)

    testImplementation(libs.junit.jupiter)
    testImplementation(libs.kotlin.test.junit5)
    testRuntimeOnly(libs.junit.platform.launcher)

    androidTestImplementation(libs.androidx.test.ext.junit)
    androidTestImplementation(libs.androidx.test.espresso.core)
    androidTestImplementation(platform(libs.androidx.compose.bom))
    androidTestImplementation(libs.androidx.compose.ui.test.junit4)

    debugImplementation(libs.androidx.compose.ui.tooling)
    debugImplementation(libs.androidx.compose.ui.test.manifest)
}
