package com.swolo.feature.communities

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

@Serializable
data class ProfileSummaryDto(
    @SerialName("user_id") val userId: String,
    val username: String = "",
    @SerialName("display_name") val displayName: String = "Member",
    @SerialName("avatar_url") val avatarUrl: String? = null,
    @SerialName("verified_professional") val verifiedProfessional: Boolean = false,
)

@Serializable
data class ActivityDto(
    val id: String,
    val name: String,
    val slug: String = "",
)

@Serializable
data class PageDto(
    @SerialName("next_cursor") val nextCursor: String? = null,
    @SerialName("has_more") val hasMore: Boolean = false,
    val limit: Int = 20,
)

@Serializable
data class ClubRulesDto(val version: Int = 1, val body: String = "")

@Serializable
data class ClubVenueDto(
    val id: String,
    val name: String,
    val city: String? = null,
    @SerialName("venue_type") val venueType: String? = null,
    @SerialName("is_primary") val isPrimary: Boolean = false,
    @SerialName("photo_url") val photoUrl: String? = null,
)

@Serializable
data class ClubDto(
    val id: String,
    val name: String,
    val slug: String = "",
    val description: String? = null,
    @SerialName("avatar_url") val avatarUrl: String? = null,
    @SerialName("privacy_mode") val privacyMode: String = "public",
    @SerialName("member_count") val memberCount: Int = 0,
    val activities: List<ActivityDto> = emptyList(),
    @SerialName("operating_city") val operatingCity: String? = null,
    @SerialName("operating_country_code") val operatingCountryCode: String? = null,
    @SerialName("operating_area") val operatingArea: String? = null,
    @SerialName("beginner_friendly") val beginnerFriendly: Boolean = false,
    @SerialName("all_abilities_welcome") val allAbilitiesWelcome: Boolean = false,
    @SerialName("welcome_message") val welcomeMessage: String? = null,
    @SerialName("contact_email") val contactEmail: String? = null,
    @SerialName("website_url") val websiteUrl: String? = null,
    val rules: ClubRulesDto? = null,
    val venues: List<ClubVenueDto> = emptyList(),
    val trainers: List<ProfileSummaryDto> = emptyList(),
    val organiser: ProfileSummaryDto? = null,
    @SerialName("viewer_membership") val viewerMembership: String = "none",
    @SerialName("viewer_role") val viewerRole: String? = null,
    @SerialName("viewer_permissions") val viewerPermissions: List<String> = emptyList(),
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
)

@Serializable
data class ClubsPage(
    val data: List<ClubDto> = emptyList(),
    val page: PageDto = PageDto(),
)

@Serializable
data class ClubCreateBody(
    val name: String,
    val description: String,
    @SerialName("privacy_mode") val privacyMode: String,
    @SerialName("activity_node_ids") val activityNodeIds: List<String>,
    @SerialName("country_code") val countryCode: String? = null,
    val city: String? = null,
    @SerialName("operating_area") val operatingArea: String? = null,
    val rules: String? = null,
    @SerialName("welcome_message") val welcomeMessage: String? = null,
    @SerialName("beginner_friendly") val beginnerFriendly: Boolean = false,
    @SerialName("all_abilities_welcome") val allAbilitiesWelcome: Boolean = false,
    @SerialName("avatar_media_id") val avatarMediaId: String? = null,
    @SerialName("venue_ids") val venueIds: List<String> = emptyList(),
    @SerialName("trainer_user_ids") val trainerUserIds: List<String> = emptyList(),
)

@Serializable
data class ClubUpdateBody(
    val name: String? = null,
    val description: String? = null,
    @SerialName("privacy_mode") val privacyMode: String? = null,
    @SerialName("activity_node_ids") val activityNodeIds: List<String>? = null,
    val city: String? = null,
    @SerialName("operating_area") val operatingArea: String? = null,
    val rules: String? = null,
    @SerialName("welcome_message") val welcomeMessage: String? = null,
    @SerialName("beginner_friendly") val beginnerFriendly: Boolean? = null,
    @SerialName("all_abilities_welcome") val allAbilitiesWelcome: Boolean? = null,
)

@Serializable
data class MembershipStateDto(
    val state: String,
    @SerialName("club_id") val clubId: String? = null,
    @SerialName("crew_id") val crewId: String? = null,
)

@Serializable
data class ClubMemberDto(
    val user: ProfileSummaryDto? = null,
    val role: String = "member",
    val status: String = "active",
    @SerialName("joined_at") val joinedAt: String? = null,
    @SerialName("is_newcomer") val isNewcomer: Boolean = false,
    @SerialName("newcomer_buddy") val newcomerBuddy: ProfileSummaryDto? = null,
)

@Serializable
data class ClubMembersPage(
    val data: List<ClubMemberDto> = emptyList(),
    val page: PageDto = PageDto(),
)

@Serializable
data class ClubInvitationDto(
    val id: String,
    @SerialName("club_id") val clubId: String,
    @SerialName("club_name") val clubName: String = "",
    val inviter: ProfileSummaryDto? = null,
    val invitee: ProfileSummaryDto? = null,
    val status: String = "pending",
    @SerialName("expires_at") val expiresAt: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
)

@Serializable
data class ClubInvitationsPage(val data: List<ClubInvitationDto> = emptyList())

@Serializable
data class ClubInviteBody(
    @SerialName("user_id") val userId: String,
    val role: String = "member",
)

@Serializable
data class ClubMemberRoleBody(val role: String)

@Serializable
data class ClubPermissionDto(
    val role: String,
    @SerialName("permission_key") val permissionKey: String,
    val allowed: Boolean,
)

@Serializable
data class ClubPermissionsBody(val permissions: List<ClubPermissionDto>)

@Serializable
data class ChannelDto(
    val id: String,
    val kind: String = "general",
    val name: String = "",
    val visibility: String = "members",
    @SerialName("allowed_roles") val allowedRoles: List<String> = emptyList(),
    @SerialName("conversation_id") val conversationId: String? = null,
    val description: String? = null,
    @SerialName("is_archived") val isArchived: Boolean = false,
)

@Serializable
data class ChannelsPage(val data: List<ChannelDto> = emptyList())

@Serializable
data class ChannelCreateBody(
    val name: String,
    val kind: String = "member_created",
    val visibility: String = "members",
    val description: String? = null,
    @SerialName("allowed_roles") val allowedRoles: List<String>? = null,
    @SerialName("activity_node_id") val activityNodeId: String? = null,
)

@Serializable
data class MessageDto(
    val id: String,
    @SerialName("conversation_id") val conversationId: String? = null,
    val seq: Long = 0,
    val sender: ProfileSummaryDto? = null,
    val kind: String = "text",
    val body: String? = null,
    @SerialName("reply_to_id") val replyToId: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("edited_at") val editedAt: String? = null,
)

@Serializable
data class MessagesPage(
    val data: List<MessageDto> = emptyList(),
    val page: PageDto = PageDto(),
)

@Serializable
data class MessageBody(
    @SerialName("client_message_id") val clientMessageId: String,
    val body: String,
    @SerialName("reply_to_id") val replyToId: String? = null,
)

@Serializable
data class PostMediaDto(val id: String, val url: String? = null)

@Serializable
data class ClubPostDto(
    val id: String,
    val author: ProfileSummaryDto? = null,
    val kind: String = "post",
    val body: String = "",
    val media: List<PostMediaDto> = emptyList(),
    @SerialName("comment_count") val commentCount: Int = 0,
    @SerialName("reaction_count") val reactionCount: Int = 0,
    @SerialName("viewer_reacted") val viewerReacted: Boolean = false,
    @SerialName("created_at") val createdAt: String? = null,
)

@Serializable
data class ClubPostsPage(
    val data: List<ClubPostDto> = emptyList(),
    val page: PageDto = PageDto(),
)

@Serializable
data class PostCreateBody(
    val body: String,
    val kind: String = "post",
    @SerialName("media_ids") val mediaIds: List<String> = emptyList(),
)

@Serializable
data class CommentDto(
    val id: String,
    val author: ProfileSummaryDto? = null,
    val body: String = "",
    @SerialName("parent_comment_id") val parentCommentId: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
)

@Serializable
data class CommentsPage(val data: List<CommentDto> = emptyList())

@Serializable
data class CommentBody(val body: String)

@Serializable
data class ReactionBody(@SerialName("reaction_type") val reactionType: String)

@Serializable
data class MilestoneDto(
    val id: String,
    val kind: String = "",
    @SerialName("achieved_at") val achievedAt: String? = null,
    val payload: JsonElement? = null,
    val title: String? = null,
    val description: String? = null,
)

@Serializable
data class MilestonesPage(val data: List<MilestoneDto> = emptyList())

@Serializable
data class BuddyBody(@SerialName("buddy_user_id") val buddyUserId: String)

@Serializable
data class CrewAvailabilityDto(
    val id: String? = null,
    val weekday: Int = 1,
    @SerialName("start_local_time") val startLocalTime: String = "18:00",
    @SerialName("end_local_time") val endLocalTime: String = "19:00",
    val timezone: String = "Europe/London",
    val note: String? = null,
)

@Serializable
data class CrewAvailabilityPage(val data: List<CrewAvailabilityDto> = emptyList())

@Serializable
data class CrewAvailabilityBody(val windows: List<CrewAvailabilityDto>)

@Serializable
data class CrewDto(
    val id: String,
    val name: String,
    val description: String? = null,
    @SerialName("activity_node_id") val activityNodeId: String = "",
    @SerialName("activity_name") val activityName: String = "",
    @SerialName("club_id") val clubId: String? = null,
    @SerialName("member_count") val memberCount: Int = 0,
    @SerialName("join_policy") val joinPolicy: String = "request",
    @SerialName("welcome_message") val welcomeMessage: String? = null,
    @SerialName("beginner_friendly") val beginnerFriendly: Boolean = false,
    @SerialName("all_abilities_welcome") val allAbilitiesWelcome: Boolean = false,
    @SerialName("viewer_status") val viewerStatus: String = "none",
    @SerialName("viewer_role") val viewerRole: String? = null,
    @SerialName("created_by") val createdBy: String? = null,
    @SerialName("event_count") val eventCount: Int = 0,
    val members: List<ProfileSummaryDto> = emptyList(),
    val availability: List<CrewAvailabilityDto> = emptyList(),
    @SerialName("created_at") val createdAt: String? = null,
)

@Serializable
data class CrewsPage(
    val data: List<CrewDto> = emptyList(),
    val page: PageDto = PageDto(),
)

@Serializable
data class CrewCreateBody(
    val name: String,
    val description: String? = null,
    @SerialName("activity_node_id") val activityNodeId: String,
    @SerialName("club_id") val clubId: String? = null,
    @SerialName("join_policy") val joinPolicy: String = "request",
    @SerialName("welcome_message") val welcomeMessage: String? = null,
    @SerialName("beginner_friendly") val beginnerFriendly: Boolean = false,
    @SerialName("all_abilities_welcome") val allAbilitiesWelcome: Boolean = false,
)

@Serializable
data class CrewUpdateBody(
    val name: String? = null,
    val description: String? = null,
    @SerialName("activity_node_id") val activityNodeId: String? = null,
    @SerialName("club_id") val clubId: String? = null,
    @SerialName("join_policy") val joinPolicy: String? = null,
    @SerialName("welcome_message") val welcomeMessage: String? = null,
    @SerialName("beginner_friendly") val beginnerFriendly: Boolean? = null,
    @SerialName("all_abilities_welcome") val allAbilitiesWelcome: Boolean? = null,
)

@Serializable
data class CrewMemberDto(
    val user: ProfileSummaryDto? = null,
    val role: String = "member",
    val status: String = "active",
    @SerialName("joined_at") val joinedAt: String? = null,
)

@Serializable
data class CrewMembersPage(val data: List<CrewMemberDto> = emptyList())

@Serializable
data class CrewInvitationDto(
    val id: String,
    @SerialName("crew_id") val crewId: String,
    @SerialName("crew_name") val crewName: String = "",
    val inviter: ProfileSummaryDto? = null,
    val invitee: ProfileSummaryDto? = null,
    val status: String = "pending",
    @SerialName("expires_at") val expiresAt: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
)

@Serializable
data class CrewInvitationsPage(val data: List<CrewInvitationDto> = emptyList())

@Serializable
data class CrewInviteBody(@SerialName("invitee_id") val inviteeId: String)

@Serializable
data class TaxonomyResponse(val data: List<ActivityDto> = emptyList())

enum class CommunitySection { CLUBS, CREWS, INVITES }

data class ClubDraft(
    val name: String = "",
    val description: String = "",
    val privacyMode: String = "public",
    val activityNodeId: String? = null,
    val city: String = "",
    val operatingArea: String = "",
    val rules: String = "",
    val welcomeMessage: String = "",
    val beginnerFriendly: Boolean = true,
    val allAbilitiesWelcome: Boolean = true,
    val venueIds: String = "",
    val trainerUserIds: String = "",
    val avatarMediaId: String = "",
) {
    val valid: Boolean get() = name.isNotBlank() && description.isNotBlank() && activityNodeId != null
}

data class CrewDraft(
    val name: String = "",
    val description: String = "",
    val activityNodeId: String? = null,
    val clubId: String = "",
    val joinPolicy: String = "request",
    val beginnerFriendly: Boolean = true,
    val allAbilitiesWelcome: Boolean = true,
) {
    val valid: Boolean get() = name.isNotBlank() && activityNodeId != null
}
