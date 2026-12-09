plugins {
    id("swolo.android.library")
    id("swolo.android.serialization")
}

android {
    namespace = "com.swolo.core.navigation"
}

dependencies {
    implementation(libs.androidx.navigation.compose)
    implementation(libs.kotlinx.serialization.json)
}
