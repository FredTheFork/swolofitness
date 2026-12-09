plugins {
    id("swolo.android.feature")
    id("swolo.android.serialization")
}

android {
    namespace = "com.swolo.feature.settings"
}

dependencies {
    implementation(project(":core:common"))
    implementation(project(":core:network"))
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.androidx.hilt.navigation.compose)
}
