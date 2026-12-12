package com.swolo.app.demo

import com.swolo.feature.onboarding.ProfileResponse
import com.swolo.feature.onboarding.TrainingPreferencesBody
import com.swolo.feature.profile.ActivitiesResponse
import com.swolo.feature.profile.ActivityInterest

/**
 * TEMPORARY sample account data for TEST MODE: taxonomy, map config,
 * onboarding preferences and the profile edit calls.
 */
object DemoAccount {
    fun handle(call: DemoCall, state: DemoState): DemoReply? = when {
        call.method == "GET" && call.path == "/v1/taxonomy" -> DemoReply(200, toJson(taxonomy()))
        call.method == "GET" && call.path == "/v1/config" -> DemoReply(200, """{"map_style_url":null}""")
        call.method == "GET" && call.path == "/v1/me/preferences" ->
            DemoReply(200, toJson(preferences))
        call.method == "PUT" && call.path == "/v1/me/preferences" -> DemoReply(200)
        call.method == "PUT" && call.path == "/v1/me/activities" -> DemoReply(200)
        // The profile screen reads the member's activity interests on load.
        call.method == "GET" && call.path == "/v1/me/activities" ->
            DemoReply(200, toJson(activities))
        call.method == "GET" && call.path == "/v1/me/profile" -> DemoReply(200, toJson(profile(state)))
        call.method == "PATCH" && call.path == "/v1/me/profile" -> {
            call.bodyString("display_name")?.takeIf { it.isNotBlank() }?.let { state.displayName = it }
            // Onboarding saves the profile last. In this sandbox that is the
            // signal that setup is done, so the next /v1/me opens the app.
            state.onboardingComplete = true
            DemoReply(200, toJson(profile(state)))
        }
        call.method == "PUT" && call.path == "/v1/me/username" -> {
            call.bodyString("username")?.takeIf { it.isNotBlank() }?.let { state.username = it }
            DemoReply(200)
        }
        call.method == "GET" && call.path == "/v1/me/onboarding" ->
            DemoReply(200, """{"onboarding_complete":${state.onboardingComplete}}""")
        // The onboarding Continue button is the point where the tester is done.
        call.method == "POST" && call.path == "/v1/me/onboarding/complete" -> {
            state.onboardingComplete = true
            DemoReply(204)
        }
        else -> null
    }

    private fun profile(state: DemoState): ProfileResponse = ProfileResponse(
        displayName = state.displayName,
        bio = "Testing SWOLO in Android Studio.",
        city = "London",
        region = "England",
        countryCode = "GB",
        timezone = "Europe/London",
    )

    private fun taxonomy(): DemoNodes = DemoNodes(
        data = listOf(
            DemoNode(
                id = DemoState.ACTIVITY_ID,
                name = "Strength training",
                nodeType = "subcategory",
                active = true,
                path = "fitness.strength",
                slug = "strength-training",
            ),
            DemoNode(
                id = DemoState.ACTIVITY_TWO_ID,
                name = "Running",
                nodeType = "subcategory",
                active = true,
                path = "fitness.running",
                slug = "running",
            ),
            DemoNode(
                id = "cccccccc-cccc-4ccc-8ccc-eeeeeeeeeeee",
                name = "Yoga",
                nodeType = "subcategory",
                active = true,
                path = "fitness.yoga",
                slug = "yoga",
            ),
            DemoNode(
                id = "cccccccc-cccc-4ccc-8ccc-ffffffffffff",
                name = "Climbing",
                nodeType = "subcategory",
                active = true,
                path = "fitness.climbing",
                slug = "climbing",
            ),
            DemoNode(
                id = "cccccccc-cccc-4ccc-8ccc-111111111111",
                name = "Fitness",
                nodeType = "category",
                active = true,
                path = "fitness",
                slug = "fitness",
            ),
        ),
    )

    private val activities = ActivitiesResponse(
        data = listOf(
            ActivityInterest(
                activityNodeId = DemoState.ACTIVITY_ID,
                experienceLevel = "intermediate",
                favourite = true,
            ),
            ActivityInterest(
                activityNodeId = DemoState.ACTIVITY_TWO_ID,
                experienceLevel = "beginner",
                favourite = false,
            ),
        ),
    )

    private val preferences = TrainingPreferencesBody(
        intensity = "moderate",
        environment = listOf("gym", "outdoors"),
        groupSizePreference = "small",
        socialIntent = "both",
        frequency = "weekly",
        partnerPreference = "both",
        communityPreference = "both",
    )
}

@kotlinx.serialization.Serializable
private data class DemoNodes(val data: List<DemoNode>)

@kotlinx.serialization.Serializable
private data class DemoNode(
    val id: String,
    val name: String,
    @kotlinx.serialization.SerialName("node_type") val nodeType: String,
    @kotlinx.serialization.SerialName("is_active") val active: Boolean,
    val path: String,
    val slug: String,
)
