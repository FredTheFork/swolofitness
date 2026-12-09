plugins {
    `kotlin-dsl`
}

group = "com.swolo.buildlogic"

// These versions must match gradle/libs.versions.toml. The CI architecture check
// compares the two files so a plugin upgrade cannot silently drift.
dependencies {
    implementation("com.android.tools.build:gradle:8.10.1")
    implementation("org.jetbrains.kotlin:kotlin-gradle-plugin:2.1.21")
    implementation("org.jetbrains.kotlin:compose-compiler-gradle-plugin:2.1.21")
    implementation("org.jetbrains.kotlin:kotlin-serialization:2.1.21")
    implementation("com.google.devtools.ksp:symbol-processing-gradle-plugin:2.1.21-2.0.1")
    implementation("com.google.dagger:hilt-android-gradle-plugin:2.56.2")
}

kotlin {
    jvmToolchain(17)
}
