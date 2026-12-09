package com.swolo.feature.communities

import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

class CommunitySerializationTest {
    private val json = Json { encodeDefaults = true }

    @Test
    fun `club create body follows the backend contract`() {
        val encoded = json.encodeToString(
            ClubCreateBody(
                name = "Northside Runners",
                description = "A local running club",
                privacyMode = "approval_required",
                activityNodeIds = listOf("activity-id"),
                city = "Leeds",
                beginnerFriendly = true,
                allAbilitiesWelcome = true,
                venueIds = listOf("venue-id"),
                trainerUserIds = listOf("trainer-id"),
            ),
        )
        assertContains(encoded, "\"privacy_mode\":\"approval_required\"")
        assertContains(encoded, "\"activity_node_ids\":[\"activity-id\"]")
        assertContains(encoded, "\"venue_ids\":[\"venue-id\"]")
        assertContains(encoded, "\"trainer_user_ids\":[\"trainer-id\"]")
        assertFalse(encoded.contains("privacyMode"))
    }

    @Test
    fun `club member response accepts the server user wrapper`() {
        val decoded = Json { ignoreUnknownKeys = true }.decodeFromString<ClubMembersPage>(
            """
            {
              "data": [
                {
                  "user": {
                    "user_id": "member-1",
                    "username": "runner",
                    "display_name": "Sam"
                  },
                  "role": "organiser",
                  "status": "active",
                  "joined_at": "2026-01-01T00:00:00.000Z",
                  "is_newcomer": true,
                  "newcomer_buddy": {
                    "user_id": "buddy-1",
                    "username": "mentor",
                    "display_name": "Alex"
                  }
                }
              ],
              "page": { "next_cursor": null, "has_more": false, "limit": 20 }
            }
            """.trimIndent(),
        )
        assert(decoded.data.single().user?.displayName == "Sam")
        assert(decoded.data.single().newcomerBuddy?.displayName == "Alex")
        assert(decoded.data.single().isNewcomer)
    }

    @Test
    fun `crew invitation response keeps snake case`() {
        val decoded = Json { ignoreUnknownKeys = true }.decodeFromString<CrewInvitationsPage>(
            """
            {
              "data": [
                {
                  "id": "invite-1",
                  "crew_id": "crew-1",
                  "crew_name": "Hill Crew",
                  "status": "pending",
                  "expires_at": "2026-12-20T00:00:00.000Z",
                  "created_at": "2026-12-06T00:00:00.000Z"
                }
              ]
            }
            """.trimIndent(),
        )
        assert(decoded.data.single().crewName == "Hill Crew")
        assert(decoded.data.single().status == "pending")
    }
}
