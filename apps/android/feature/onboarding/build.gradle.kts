plugins {
    id("swolo.android.feature")
    id("swolo.android.serialization")
}

android {
    namespace = "com.swolo.feature.onboarding"
}

dependencies {
    implementation(project(":core:network"))
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.androidx.hilt.navigation.compose)
}
