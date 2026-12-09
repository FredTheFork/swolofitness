import org.gradle.api.DefaultTask
import org.gradle.api.artifacts.ProjectDependency
import org.gradle.api.provider.ListProperty
import org.gradle.api.tasks.Input
import org.gradle.api.tasks.TaskAction

plugins {
    base
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.android.library) apply false
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.kotlin.serialization) apply false
    alias(libs.plugins.ksp) apply false
    alias(libs.plugins.hilt) apply false
}

/**
 * A plain-value task: the project graph is inspected at configuration time and the
 * resulting list is the only thing serialised into the configuration cache.
 */
abstract class CheckArchitectureTask : DefaultTask() {
    @get:Input
    abstract val violations: ListProperty<String>

    @TaskAction
    fun checkGraph() {
        check(violations.get().isEmpty()) {
            "Android architecture check failed:\n" +
                violations.get().joinToString("\n") { " - $it" }
        }
    }
}

val architectureCheck = tasks.register<CheckArchitectureTask>("checkArchitecture") {
    group = "verification"
    description = "Fails when the Android module dependency rules are violated."
    violations.convention(emptyList())
}

/**
 * Enforces the module graph from docs/architecture/ANDROID_ARCHITECTURE.md §3.1.
 * This deliberately inspects declared project dependencies rather than resolved
 * configurations: it is fast enough for local feedback and cannot be defeated by
 * a dependency being unavailable during a partial checkout.
 */
gradle.projectsEvaluated {
    val foundViolations = mutableListOf<String>()

    allprojects.forEach { project ->
        project.configurations.forEach { configuration ->
            configuration.dependencies
                .withType(ProjectDependency::class.java)
                .forEach { dependency ->
                    val target = dependency.path
                    val source = project.path

                    if (source.startsWith(":core:")) {
                        if (target.startsWith(":feature:") || target == ":app") {
                            foundViolations += "$source must not depend on $target"
                        }
                        if (source == ":core:ui" &&
                            target in setOf(
                                ":core:network",
                                ":core:database",
                                ":core:datastore",
                                ":core:crypto",
                                ":core:platform",
                            )
                        ) {
                            foundViolations += ":core:ui must not depend on $target (UI has no data or platform logic)"
                        }
                    }

                    if (source.startsWith(":feature:") && target == ":app") {
                        foundViolations += "$source must not depend on :app"
                    }

                    if (source != target && source.startsWith(":feature:") && target.startsWith(":feature:")) {
                        foundViolations += "$source must not depend on $target; features communicate through :core:navigation"
                    }
                }
        }
    }

    architectureCheck.configure {
        this.violations.set(foundViolations.distinct())
    }
}

tasks.named("check") {
    dependsOn(architectureCheck)
}
