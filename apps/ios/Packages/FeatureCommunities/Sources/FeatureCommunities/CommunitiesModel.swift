import Foundation
import SwoloSession
import SwiftUI

@MainActor
public final class CommunitiesModel: ObservableObject {
    @Published public private(set) var taxonomy: [CommunityActivity] = []
    @Published public private(set) var clubs: [Club] = []
    @Published public private(set) var crews: [Crew] = []
    @Published public private(set) var clubMembers: [ClubMemberRecord] = []
    @Published public private(set) var memberRequests: [ClubMemberRecord] = []
    @Published public private(set) var clubChannels: [CommunityChannel] = []
    @Published public private(set) var clubPosts: [CommunityPost] = []
    @Published public private(set) var milestones: [CommunityMilestone] = []
    @Published public private(set) var permissions: [ClubPermission] = []
    @Published public private(set) var messages: [CommunityMessage] = []
    @Published public private(set) var comments: [CommunityComment] = []
    @Published public private(set) var clubInvitations: [ClubInvitation] = []
    @Published public private(set) var crewInvitations: [CrewInvitation] = []
    @Published public private(set) var crewMembers: [CrewMemberRecord] = []
    @Published public private(set) var crewRequests: [CrewMemberRecord] = []
    @Published public private(set) var crewChannels: [CommunityChannel] = []

    @Published public var selectedClub: Club?
    @Published public var selectedCrew: Crew?
    @Published public var selectedChannel: CommunityChannel?
    @Published public var selectedPost: CommunityPost?
    @Published public var selectedCrewChannel: CommunityChannel?
    @Published public var availability: [CrewAvailability] = []

    @Published public private(set) var loading = false
    @Published public private(set) var detailLoading = false
    @Published public private(set) var busy = false
    @Published public private(set) var error: String?
    @Published public private(set) var notice: String?

    @Published public var section = 0
    @Published public var searchText = ""
    @Published public var city = ""
    @Published public var activityID: UUID?
    @Published public var sort: String?
    @Published public var crewScope = "discover"
    @Published public var clubTab = 0

    private let api: CommunityAPI

    public init(baseURL: URL, session: SessionManager, clientVersion: String) {
        self.api = CommunityAPI(
            baseURL: baseURL,
            clientVersion: clientVersion,
            token: { try await session.accessToken() }
        )
    }

    public var canManageMembers: Bool {
        selectedClub?.can("club.members.manage") == true
    }

    public var canManageRoles: Bool {
        selectedClub?.can("club.roles.manage") == true
    }

    public var canManageChannels: Bool {
        selectedClub?.can("club.channels.manage") == true
            || selectedClub?.can("club.channels.create") == true
    }

    public var canPublish: Bool {
        selectedClub?.can("club.content.publish") == true
    }

    public var canPublishAnnouncement: Bool {
        ["owner", "administrator", "organiser", "head_coach", "moderator"]
            .contains(selectedClub?.viewerRole ?? "")
    }

    public func canManageEvents(_ club: Club) -> Bool {
        club.can("club.events.manage")
    }

    // MARK: - Loading

    public func load() async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            async let taxonomy = api.taxonomy()
            async let clubs = api.clubs()
            async let crews = api.crews(scope: crewScope)
            async let clubInvites = api.myClubInvitations()
            async let crewInvites = api.myCrewInvitations()
            self.taxonomy = try await taxonomy
            self.clubs = try await clubs.data
            self.crews = try await crews.data
            clubInvitations = try await clubInvites
            crewInvitations = try await crewInvites
        } catch {
            self.error = message(error)
        }
    }

    public func refreshClubs() async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            clubs = try await api.clubs(
                query: searchText,
                activityID: activityID,
                city: city,
                sort: sort
            ).data
        } catch {
            self.error = message(error)
        }
    }

    public func refreshCrews() async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            crews = try await api.crews(scope: crewScope, activityID: activityID).data
        } catch {
            self.error = message(error)
        }
    }

    public func refreshInvitations() async {
        do {
            async let clubs = api.myClubInvitations()
            async let crews = api.myCrewInvitations()
            clubInvitations = try await clubs
            crewInvitations = try await crews
        } catch {
            self.error = message(error)
        }
    }

    // MARK: - Club detail

    public func openClub(_ id: UUID) async {
        detailLoading = true
        error = nil
        clubTab = 0
        defer { detailLoading = false }
        do {
            selectedClub = try await api.club(id)
            // Secondary panels are independently permissioned. A public
            // preview must still show the club when the member-only feed or
            // channel list is unavailable to this viewer.
            clubMembers = (try? await api.clubMembers(id))?.data ?? []
            clubPosts = (try? await api.clubPosts(id))?.data ?? []
            clubChannels = (try? await api.clubChannels(id)) ?? []
            milestones = (try? await api.milestones(clubID: id)) ?? []
            if canManageMembers {
                memberRequests = (try? await api.clubMemberRequests(id))?.data ?? []
            } else {
                memberRequests = []
            }
            if canManageRoles {
                permissions = (try? await api.clubPermissions(id)) ?? []
            } else {
                permissions = []
            }
        } catch {
            self.error = message(error)
        }
    }

    public func reloadClub() async {
        guard let club = selectedClub else { return }
        await openClub(club.id)
    }

    public func closeClub() {
        selectedClub = nil
        clubMembers = []
        memberRequests = []
        clubChannels = []
        clubPosts = []
        milestones = []
        permissions = []
    }

    public func createClub(
        name: String,
        description: String,
        privacy: String,
        activityIDs: [UUID],
        city: String,
        area: String,
        rules: String,
        welcome: String,
        beginnerFriendly: Bool,
        allAbilities: Bool,
        contactEmail: String,
        website: String,
        avatarMediaID: UUID? = nil,
        venueIDs: [UUID] = [],
        trainerIDs: [UUID] = []
    ) async -> Bool {
        guard !name.trimmingCharacters(in: .whitespaces).isEmpty,
              !description.trimmingCharacters(in: .whitespaces).isEmpty,
              !activityIDs.isEmpty else {
            error = "A name, description and at least one activity are required."
            return false
        }
        busy = true
        error = nil
        defer { busy = false }
        do {
            let club = try await api.createClub(
                name: name,
                description: description,
                privacyMode: privacy,
                activityIDs: activityIDs,
                city: city,
                operatingArea: area,
                rules: rules,
                welcomeMessage: welcome,
                beginnerFriendly: beginnerFriendly,
                allAbilitiesWelcome: allAbilities,
                contactEmail: contactEmail,
                websiteURL: website,
                avatarMediaID: avatarMediaID,
                venueIDs: venueIDs,
                trainerIDs: trainerIDs
            )
            clubs.insert(club, at: 0)
            selectedClub = club
            notice = "Club created. You are the owner."
            await openClub(club.id)
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func updateClub(
        name: String,
        description: String,
        privacy: String,
        city: String,
        area: String,
        rules: String,
        welcome: String,
        beginnerFriendly: Bool,
        allAbilities: Bool,
        activityIDs: [UUID]? = nil,
        avatarMediaID: UUID? = nil,
        venueIDs: [UUID]? = nil,
        trainerIDs: [UUID]? = nil
    ) async {
        guard let club = selectedClub else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            let updated = try await api.updateClub(
                club.id,
                name: name,
                description: description,
                privacyMode: privacy,
                activityIDs: activityIDs,
                city: city,
                operatingArea: area,
                rules: rules,
                welcomeMessage: welcome,
                beginnerFriendly: beginnerFriendly,
                allAbilitiesWelcome: allAbilities,
                avatarMediaID: avatarMediaID,
                venueIDs: venueIDs,
                trainerIDs: trainerIDs
            )
            selectedClub = updated
            if let index = clubs.firstIndex(where: { $0.id == updated.id }) {
                clubs[index] = updated
            }
            notice = "Club settings updated."
        } catch {
            self.error = message(error)
        }
    }

    public func joinSelectedClub() async {
        guard let club = selectedClub else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            let result = try await api.joinClub(club.id)
            if result.state == "requested" {
                notice = "Membership requested. A club manager will review it."
                if var current = selectedClub {
                    current.viewerMembership = "requested"
                    selectedClub = current
                }
            } else {
                notice = "Welcome to the club."
                await openClub(club.id)
            }
        } catch {
            self.error = message(error)
        }
    }

    public func leaveSelectedClub() async {
        guard let club = selectedClub else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            try await api.leaveClub(club.id)
            notice = "You left the club."
            selectedClub = nil
            await refreshClubs()
        } catch {
            self.error = message(error)
        }
    }

    public func archiveSelectedClub() async {
        guard let club = selectedClub else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            try await api.archiveClub(club.id)
            notice = "Club archived."
            selectedClub = nil
            await refreshClubs()
        } catch {
            self.error = message(error)
        }
    }

    public func respondToRequest(_ member: ClubMemberRecord, accept: Bool) async {
        guard let club = selectedClub, let user = member.user else { return }
        busy = true
        defer { busy = false }
        do {
            if accept {
                try await api.acceptMember(clubID: club.id, userID: user.userId)
            } else {
                try await api.rejectMember(clubID: club.id, userID: user.userId)
            }
            memberRequests.removeAll { $0.user?.userId == user.userId }
            clubMembers = try await api.clubMembers(club.id).data
            notice = accept ? "Membership accepted." : "Membership request rejected."
        } catch {
            self.error = message(error)
        }
    }

    public func inviteMember(userID: UUID, role: String) async -> Bool {
        guard let club = selectedClub else { return false }
        busy = true
        error = nil
        defer { busy = false }
        do {
            _ = try await api.inviteToClub(clubID: club.id, userID: userID, role: role)
            notice = "Invitation sent."
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func setRole(_ member: ClubMemberRecord, role: String) async {
        guard let club = selectedClub, let user = member.user else { return }
        busy = true
        defer { busy = false }
        do {
            try await api.setMemberRole(clubID: club.id, userID: user.userId, role: role)
            clubMembers = try await api.clubMembers(club.id).data
            notice = "Role updated."
        } catch {
            self.error = message(error)
        }
    }

    public func setMemberState(_ member: ClubMemberRecord, state: String) async {
        guard let club = selectedClub, let user = member.user else { return }
        busy = true
        defer { busy = false }
        do {
            if state == "remove" {
                try await api.removeMember(clubID: club.id, userID: user.userId)
            } else {
                try await api.setMemberState(clubID: club.id, userID: user.userId, state: state)
            }
            clubMembers = try await api.clubMembers(club.id).data
            memberRequests = canManageMembers
                ? try await api.clubMemberRequests(club.id).data
                : []
            notice = "Member updated."
        } catch {
            self.error = message(error)
        }
    }

    public func assignBuddy(to member: ClubMemberRecord, buddyID: UUID) async {
        guard let club = selectedClub, let user = member.user else { return }
        busy = true
        defer { busy = false }
        do {
            try await api.assignBuddy(clubID: club.id, userID: user.userId, buddyID: buddyID)
            clubMembers = try await api.clubMembers(club.id).data
            notice = "Newcomer buddy assigned."
        } catch {
            self.error = message(error)
        }
    }

    public func togglePermission(_ permission: ClubPermission) {
        guard let index = permissions.firstIndex(where: { $0.id == permission.id }) else { return }
        let current = permissions[index]
        permissions[index] = ClubPermission(
            role: current.role,
            permissionKey: current.permissionKey,
            allowed: !current.allowed
        )
    }

    public func savePermissions() async {
        guard let club = selectedClub else { return }
        busy = true
        defer { busy = false }
        do {
            try await api.updateClubPermissions(
                club.id,
                permissions: permissions.filter { $0.role != "owner" }
            )
            notice = "Role permissions saved."
        } catch {
            self.error = message(error)
        }
    }

    public func respondToClubInvitation(_ invitation: ClubInvitation, accept: Bool) async {
        do {
            try await api.respondToClubInvitation(invitation.id, accept: accept)
            clubInvitations.removeAll { $0.id == invitation.id }
            notice = accept ? "Invitation accepted." : "Invitation declined."
            if accept {
                await refreshClubs()
            }
        } catch {
            self.error = message(error)
        }
    }

    // MARK: - Club content and channels

    public func createPost(body: String, announcement: Bool, mediaIDs: [UUID] = []) async -> Bool {
        guard let club = selectedClub else { return false }
        guard !body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            error = "Write something before publishing."
            return false
        }
        busy = true
        defer { busy = false }
        do {
            let post = try await api.createClubPost(
                clubID: club.id,
                body: body,
                kind: announcement ? "announcement" : "post",
                mediaIDs: mediaIDs
            )
            clubPosts.insert(post, at: 0)
            notice = announcement ? "Announcement published." : "Post published."
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func reloadPosts() async {
        guard let club = selectedClub else { return }
        do {
            clubPosts = try await api.clubPosts(club.id).data
        } catch {
            self.error = message(error)
        }
    }

    public func toggleReaction(_ post: CommunityPost) async {
        do {
            if post.viewerReacted == true {
                try await api.unreact(postID: post.id, reaction: "like")
            } else {
                try await api.react(postID: post.id, reaction: "like")
            }
            await reloadPosts()
        } catch {
            self.error = message(error)
        }
    }

    public func openPost(_ post: CommunityPost) async {
        selectedPost = post
        comments = []
        do {
            comments = try await api.comments(postID: post.id)
        } catch {
            self.error = message(error)
        }
    }

    public func addComment(body: String) async -> Bool {
        guard let post = selectedPost else { return false }
        guard !body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return false }
        do {
            let comment = try await api.addComment(postID: post.id, body: body)
            comments.append(comment)
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func openChannel(_ channel: CommunityChannel) async {
        selectedChannel = channel
        messages = []
        do {
            messages = try await api.messages(channelID: channel.id).data
        } catch {
            self.error = message(error)
        }
    }

    public func addChannelMessage(_ body: String) async -> Bool {
        guard let channel = selectedChannel else { return false }
        guard !body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return false }
        do {
            let message = try await api.postMessage(channelID: channel.id, body: body)
            messages.append(message)
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func createChannel(
        name: String,
        kind: String,
        visibility: String,
        description: String,
        roles: [String]
    ) async -> Bool {
        guard let club = selectedClub else { return false }
        busy = true
        defer { busy = false }
        do {
            let channel = try await api.createChannel(
                clubID: club.id,
                name: name,
                kind: kind,
                visibility: visibility,
                description: description,
                allowedRoles: roles
            )
            clubChannels.append(channel)
            notice = "Channel created."
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    // MARK: - Crews

    public func openCrew(_ id: UUID) async {
        detailLoading = true
        error = nil
        defer { detailLoading = false }
        do {
            selectedCrew = try await api.crew(id)
            availability = selectedCrew?.availability ?? []
            async let members = api.crewMembers(id)
            async let channels = api.crewChannels(id)
            crewMembers = try await members
            crewChannels = try await channels
            if selectedCrew?.isLeader == true {
                crewRequests = try await api.crewRequests(id)
            } else {
                crewRequests = []
            }
        } catch {
            self.error = message(error)
        }
    }

    public func closeCrew() {
        selectedCrew = nil
        crewMembers = []
        crewRequests = []
        crewChannels = []
        availability = []
    }

    public func createCrew(
        name: String,
        description: String,
        activityID: UUID,
        clubID: UUID?,
        joinPolicy: String,
        welcome: String,
        beginnerFriendly: Bool,
        allAbilities: Bool
    ) async -> Bool {
        guard !name.trimmingCharacters(in: .whitespaces).isEmpty else {
            error = "A crew name is required."
            return false
        }
        busy = true
        defer { busy = false }
        do {
            let crew = try await api.createCrew(
                name: name,
                description: description,
                activityID: activityID,
                clubID: clubID,
                joinPolicy: joinPolicy,
                welcomeMessage: welcome,
                beginnerFriendly: beginnerFriendly,
                allAbilitiesWelcome: allAbilities
            )
            crews.insert(crew, at: 0)
            selectedCrew = crew
            notice = "Crew created."
            await openCrew(crew.id)
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func updateSelectedCrew(
        name: String,
        description: String,
        joinPolicy: String,
        welcome: String,
        beginnerFriendly: Bool,
        allAbilities: Bool
    ) async {
        guard let crew = selectedCrew else { return }
        busy = true
        defer { busy = false }
        do {
            selectedCrew = try await api.updateCrew(
                crew.id,
                name: name,
                description: description,
                joinPolicy: joinPolicy,
                welcomeMessage: welcome,
                beginnerFriendly: beginnerFriendly,
                allAbilitiesWelcome: allAbilities
            )
            if let index = crews.firstIndex(where: { $0.id == crew.id }) {
                crews[index] = selectedCrew!
            }
            notice = "Crew updated."
        } catch {
            self.error = message(error)
        }
    }

    public func joinSelectedCrew() async {
        guard let crew = selectedCrew else { return }
        busy = true
        defer { busy = false }
        do {
            let result = try await api.joinCrew(crew.id)
            if result.state == "requested" {
                notice = "Crew request sent."
                if var current = selectedCrew {
                    current.viewerStatus = "requested"
                    selectedCrew = current
                }
            } else {
                notice = "You joined the crew."
                await openCrew(crew.id)
            }
            await refreshCrews()
        } catch {
            self.error = message(error)
        }
    }

    public func leaveSelectedCrew() async {
        guard let crew = selectedCrew else { return }
        busy = true
        defer { busy = false }
        do {
            try await api.leaveCrew(crew.id)
            notice = "You left the crew."
            selectedCrew = nil
            await refreshCrews()
        } catch {
            self.error = message(error)
        }
    }

    public func respondToCrewRequest(_ request: CrewMemberRecord, accept: Bool) async {
        guard let crew = selectedCrew, let user = request.user else { return }
        do {
            try await api.respondToCrewRequest(crewID: crew.id, userID: user.userId, accept: accept)
            crewRequests.removeAll { $0.user?.userId == user.userId }
            crewMembers = try await api.crewMembers(crew.id)
            notice = accept ? "Crew request accepted." : "Crew request rejected."
        } catch {
            self.error = message(error)
        }
    }

    public func removeCrewMember(_ member: CrewMemberRecord) async {
        guard let crew = selectedCrew, let user = member.user else { return }
        do {
            try await api.removeCrewMember(crewID: crew.id, userID: user.userId)
            crewMembers = try await api.crewMembers(crew.id)
            notice = "Crew member removed."
        } catch {
            self.error = message(error)
        }
    }

    public func inviteToCrew(userID: UUID) async -> Bool {
        guard let crew = selectedCrew else { return false }
        do {
            _ = try await api.inviteToCrew(crewID: crew.id, userID: userID)
            notice = "Crew invitation sent."
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func respondToCrewInvitation(_ invitation: CrewInvitation, accept: Bool) async {
        do {
            try await api.respondToCrewInvitation(invitation.id, accept: accept)
            crewInvitations.removeAll { $0.id == invitation.id }
            notice = accept ? "Crew invitation accepted." : "Crew invitation declined."
            if accept {
                await refreshCrews()
            }
        } catch {
            self.error = message(error)
        }
    }

    public func openCrewChannel(_ channel: CommunityChannel) async {
        selectedCrewChannel = channel
        messages = []
        do {
            messages = try await api.messages(channelID: channel.id).data
        } catch {
            self.error = message(error)
        }
    }

    public func addCrewChannelMessage(_ body: String) async -> Bool {
        guard let channel = selectedCrewChannel else { return false }
        guard !body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return false }
        do {
            let message = try await api.postMessage(channelID: channel.id, body: body)
            messages.append(message)
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func addAvailabilityWindow() {
        availability.append(
            CrewAvailability(weekday: 2, startLocalTime: "18:00", endLocalTime: "20:00")
        )
    }

    public func removeAvailability(at index: Int) {
        guard availability.indices.contains(index) else { return }
        availability.remove(at: index)
    }

    public func saveAvailability() async {
        guard let crew = selectedCrew else { return }
        busy = true
        defer { busy = false }
        do {
            availability = try await api.replaceCrewAvailability(crew.id, windows: availability)
            notice = "Recurring availability saved."
        } catch {
            self.error = message(error)
        }
    }

    // MARK: - Messages

    public func dismissMessages() {
        error = nil
        notice = nil
    }

    public func message(_ error: Error) -> String {
        (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
}

public let communityWeekdays = [
    "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"
]
