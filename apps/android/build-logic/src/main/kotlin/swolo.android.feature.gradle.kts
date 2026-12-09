plugins {
    id("swolo.android.library")
    id("swolo.android.compose")
    id("swolo.android.hilt")
}

// Every feature gets the same base contracts. A feature may add its own
// :core:* dependencies, but never another :feature:* module (§3.1).
dependencies {
    add("implementation", project(":core:common"))
    add("implementation", project(":core:model"))
    add("implementation", project(":core:navigation"))
    add("implementation", project(":core:ui"))
}
