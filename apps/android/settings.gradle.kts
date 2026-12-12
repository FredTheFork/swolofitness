pluginManagement {
    repositories {
        google {
            content {
                includeGroupByRegex("com\\.android.*")
                includeGroupByRegex("com\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        mavenCentral()
        gradlePluginPortal()
    }
    includeBuild("build-logic")
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "SwoloAndroid"

include(":app")

// Core modules: shared primitives and platform infrastructure. No feature module
// may be a dependency of a core module.
include(":core:model")
include(":core:common")
include(":core:network")
include(":core:database")
include(":core:datastore")
include(":core:crypto")
include(":core:platform")
include(":core:navigation")
include(":core:ui")
include(":core:analytics")
include(":core:testing")

// Feature modules are registered here in the phase that owns them. Every feature
// follows the same Gradle convention and may depend only on :core:* modules.
include(":feature:auth")
include(":feature:onboarding")
include(":feature:profile")
include(":feature:settings")
include(":feature:safety")
include(":feature:venues")
include(":feature:discover")
include(":feature:communities")
include(":feature:events")
include(":feature:messages")
include(":feature:feed")
include(":feature:checkins")
include(":feature:moments")
include(":feature:trainers")
include(":feature:billing")
