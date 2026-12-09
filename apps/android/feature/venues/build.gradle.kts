plugins {
    id("swolo.android.feature")
    id("swolo.android.serialization")
}

android {
    namespace = "com.swolo.feature.venues"
}

dependencies {
    implementation(project(":core:network"))
    implementation(libs.maplibre.android)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.hilt.navigation.compose)
    implementation(libs.kotlinx.coroutines.android)
}
