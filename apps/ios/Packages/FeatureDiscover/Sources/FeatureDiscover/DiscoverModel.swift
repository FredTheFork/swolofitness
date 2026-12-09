import Foundation
import SwoloSession
import SwiftUI

@MainActor
public final class DiscoverModel: ObservableObject {
    @Published public private(set) var recommendations: [Recommendation] = []
    @Published public private(set) var partnerResults: [Recommendation] = []
    @Published public private(set) var groups: [GroupRecommendation] = []
    @Published public private(set) var invitations: [PartnerInvitation] = []
    @Published public private(set) var connectionRequests: [ConnectionRequest] = []
    @Published public private(set) var connections: [MemberConnection] = []
    @Published public private(set) var followRequests: [FollowRequest] = []
    @Published public private(set) var sharedContext: SharedContext?
    @Published public private(set) var sharedName = ""
    @Published public var sharedPresented = false
    @Published public private(set) var following: Set<UUID> = []
    @Published public private(set) var pendingFollows: Set<UUID> = []
    @Published public var availability: [AvailabilityWindow] = []
    @Published public private(set) var routine = RoutineState(
        enabled: false,
        matchingEnabled: false,
        visibility: "nobody",
        sampleThreshold: 5,
        data: []
    )
    @Published public private(set) var location = LocationSetting(
        city: nil,
        region: nil,
        countryCode: nil,
        source: nil,
        accuracyMetres: nil,
        hasCoordinates: false,
        updatedAt: nil
    )
    @Published public private(set) var privacy: PrivacySettings?
    @Published public private(set) var taxonomy: [DiscoveryActivity] = []
    @Published public private(set) var searchResults: [SearchItem] = []
    @Published public private(set) var activityResults: [DiscoveryActivity] = []
    @Published public var searchQuery = ""
    @Published public var searchType = "all"
    @Published public var searchCity = ""
    @Published public var searchActivityID: UUID?
    @Published public var searchAvailability = "any"
    @Published public var searchSort = "relevance"
    @Published public private(set) var loading = false
    @Published public private(set) var error: String?
    @Published public private(set) var notice: String?

    @Published public var section = 0
    @Published public var activityID: UUID?
    @Published public var venueID = ""
    @Published public var startsAt = ""
    @Published public var level = "any"
    @Published public var groupSize = 4
    @Published public var city = ""
    @Published public var invitationDirection = "incoming"
    @Published public var connectionDirection = "incoming"
    @Published public var inviteTarget: ProfileSummary?

    private let api: DiscoverAPI

    public init(baseURL: URL, session: SessionManager, clientVersion: String) {
        self.api = DiscoverAPI(
            baseURL: baseURL,
            clientVersion: clientVersion,
            token: { try await session.accessToken() }
        )
    }

    public var selectedActivityName: String? {
        taxonomy.first { $0.id == activityID }?.name
    }

    public var isHiddenFromMatching: Bool {
        privacy?.matchingOptOut ?? true
    }

    public func load() async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            taxonomy = try await api.taxonomy()
            if activityID == nil { activityID = taxonomy.first?.id }
            async let people = api.recommendations()
            async let routineState = api.routine()
            async let locationState = api.location()
            async let privacyState = api.privacy()
            async let availabilityState = api.availability()
            let page = try await people
            recommendations = page.data
            routine = try await routineState
            location = try await locationState
            privacy = try await privacyState
            availability = try await availabilityState.data
            city = location.city ?? ""
        } catch {
            self.error = message(error)
        }
    }

    public func loadPeople() async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            let page = try await api.recommendations()
            recommendations = page.data
            mergeFollowState(page.data)
        } catch {
            self.error = message(error)
        }
    }

    private func mergeFollowState(_ items: [Recommendation]) {
        for item in items {
            if item.viewerFollowing == true {
                following.insert(item.profile.userId)
            }
            if item.viewerFollowPending == true {
                pendingFollows.insert(item.profile.userId)
            }
        }
    }

    public func runSearch() async {
        guard !searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        loading = true
        error = nil
        defer { loading = false }
        do {
            async let results = api.search(
                query: searchQuery,
                type: searchType,
                city: searchCity,
                activityID: searchActivityID,
                availability: searchAvailability,
                sort: searchSort
            )
            async let activities = api.activitySearch(query: searchQuery)
            searchResults = try await results.data
            activityResults = try await activities
        } catch {
            self.error = message(error)
        }
    }

    public func loadInvitations() async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            invitations = try await api.invitations(direction: invitationDirection).data
        } catch {
            self.error = message(error)
        }
    }

    public func searchPartner() async {
        guard let activityID else {
            error = "Choose an activity first."
            return
        }
        loading = true
        error = nil
        defer { loading = false }
        do {
            let page = try await api.partnerSearch(
                activityID: activityID,
                venueID: UUID(uuidString: venueID.trimmingCharacters(in: .whitespaces)),
                startsAt: startsAt.trimmingCharacters(in: .whitespaces),
                level: level
            )
            partnerResults = page.data
            mergeFollowState(page.data)
        } catch {
            self.error = message(error)
        }
    }

    public func findGroups() async {
        guard let activityID else {
            error = "Choose an activity first."
            return
        }
        loading = true
        error = nil
        defer { loading = false }
        do {
            groups = try await api.groups(
                activityID: activityID,
                venueID: UUID(uuidString: venueID.trimmingCharacters(in: .whitespaces)),
                startsAt: startsAt.trimmingCharacters(in: .whitespaces),
                size: groupSize
            ).data
        } catch {
            self.error = message(error)
        }
    }

    public func toggleFollow(_ userID: UUID) async {
        let isFollowing = following.contains(userID)
        let isPending = pendingFollows.contains(userID)
        do {
            if isFollowing || isPending {
                try await api.unfollow(userID)
                following.remove(userID)
                pendingFollows.remove(userID)
                notice = isPending ? "Follow request withdrawn." : "Unfollowed."
            } else {
                let status = try await api.follow(userID)
                if status == 202 {
                    pendingFollows.insert(userID)
                    notice = "Follow request sent. You will see them as following once accepted."
                } else {
                    following.insert(userID)
                    notice = "Following."
                }
            }
        } catch {
            self.error = message(error)
        }
    }

    public func addAvailability() {
        availability.append(
            AvailabilityWindow(
                weekday: "monday",
                startLocalTime: "18:00",
                endLocalTime: "20:00",
                timezone: TimeZone.current.identifier
            )
        )
    }

    public func removeAvailability(at index: Int) {
        guard availability.indices.contains(index) else { return }
        availability.remove(at: index)
    }

    public func saveAvailability() async {
        do {
            availability = try await api.setAvailability(availability).data
            notice = "Availability saved. It is used for matching only within your privacy settings."
        } catch {
            self.error = message(error)
        }
    }

    public func mute(_ userID: UUID) async {
        do {
            try await api.mute(userID)
            recommendations.removeAll { $0.profile.userId == userID }
            partnerResults.removeAll { $0.profile.userId == userID }
            notice = "Member muted."
        } catch {
            self.error = message(error)
        }
    }

    public func block(_ userID: UUID) async {
        do {
            try await api.block(userID)
            recommendations.removeAll { $0.profile.userId == userID }
            partnerResults.removeAll { $0.profile.userId == userID }
            connections.removeAll { $0.profile?.userId == userID }
            notice = "Member blocked. They will no longer appear in matching."
        } catch {
            self.error = message(error)
        }
    }

    public func loadConnections() async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            async let requests = api.connectionRequests(direction: connectionDirection)
            async let members = api.connections()
            async let follows = api.followRequests()
            let requestPage = try await requests
            let connectionPage = try await members
            let followPage = try await follows
            connectionRequests = requestPage.data
            connections = connectionPage.data
            followRequests = followPage.data
        } catch {
            self.error = message(error)
        }
    }

    public func respondFollowRequest(_ request: FollowRequest, accept: Bool) async {
        do {
            try await api.respondFollowRequest(request.id, accept: accept)
            followRequests.removeAll { $0.id == request.id }
            notice = accept ? "Follow request accepted." : "Follow request declined."
        } catch {
            self.error = message(error)
        }
    }

    public func setConnectionDirection(_ direction: String) async {
        connectionDirection = direction
        await loadConnections()
    }

    public func respondConnectionRequest(_ request: ConnectionRequest, accept: Bool) async {
        do {
            if accept {
                try await api.acceptConnectionRequest(request.id)
            } else {
                try await api.declineConnectionRequest(request.id)
            }
            connectionRequests.removeAll { $0.id == request.id }
            notice = accept ? "Connection request accepted." : "Connection declined."
        } catch {
            self.error = message(error)
        }
    }

    public func openSharedContext(userID: UUID, name: String) async {
        do {
            sharedContext = try await api.sharedContext(userID: userID)
            sharedName = name
            sharedPresented = true
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    public func removeConnection(_ userID: UUID) async {
        do {
            try await api.removeConnection(userID)
            connections.removeAll { $0.profile?.userId == userID }
            notice = "Connection removed."
        } catch {
            self.error = message(error)
        }
    }

    public func connect(_ userID: UUID) async {
        do {
            try await api.requestConnection(userID)
            notice = "Connection request sent."
        } catch {
            self.error = message(error)
        }
    }

    public func dismiss(_ recommendation: Recommendation) async {
        do {
            try await api.feedback(recommendationID: recommendation.id)
            recommendations.removeAll { $0.id == recommendation.id }
            partnerResults.removeAll { $0.id == recommendation.id }
            notice = "We won't show that recommendation again for now."
        } catch {
            self.error = message(error)
        }
    }

    public func sendInvitation(
        target: ProfileSummary,
        activityID: UUID,
        startsAt: String,
        note: String
    ) async -> Bool {
        guard startsAt.trimmingCharacters(in: .whitespaces).isEmpty == false else {
            error = "Enter an ISO-8601 start time, for example 2026-12-11T18:00:00Z."
            return false
        }
        do {
            _ = try await api.createInvitation(
                recipientID: target.userId,
                activityID: activityID,
                venueID: UUID(uuidString: venueID.trimmingCharacters(in: .whitespaces)),
                startsAt: startsAt.trimmingCharacters(in: .whitespaces),
                level: level,
                note: note
            )
            notice = "Invitation sent to \(target.displayName)."
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func respond(_ invitation: PartnerInvitation, accept: Bool) async {
        do {
            if accept {
                try await api.acceptInvitation(invitation.id)
            } else {
                try await api.declineInvitation(invitation.id)
            }
            await loadInvitations()
            notice = accept ? "Invitation accepted." : "Invitation declined."
        } catch {
            self.error = message(error)
        }
    }

    public func withdraw(_ invitation: PartnerInvitation) async {
        do {
            try await api.withdrawInvitation(invitation.id)
            await loadInvitations()
            notice = "Invitation withdrawn."
        } catch {
            self.error = message(error)
        }
    }

    public func setRoutineEnabled(_ enabled: Bool) async {
        await patchRoutine(RoutinePatch(enabled: enabled, matchingEnabled: nil, visibility: nil))
    }

    public func setRoutineMatching(_ enabled: Bool) async {
        await patchRoutine(RoutinePatch(enabled: nil, matchingEnabled: enabled, visibility: nil))
    }

    public func setRoutineVisibility(connections: Bool) async {
        await patchRoutine(
            RoutinePatch(enabled: nil, matchingEnabled: nil, visibility: connections ? "connections" : "nobody")
        )
    }

    public func resetRoutine() async {
        do {
            try await api.resetRoutine()
            routine = try await api.routine()
            notice = "Derived routine data was reset."
        } catch {
            self.error = message(error)
        }
    }

    public func removeSignal(_ signal: RoutineSignal) async {
        do {
            try await api.removeSignal(signal.id)
            routine = try await api.routine()
            notice = "That routine signal was removed."
        } catch {
            self.error = message(error)
        }
    }

    public func saveCity() async {
        let trimmed = city.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            error = "Enter a town or city."
            return
        }
        do {
            location = try await api.setLocation(city: trimmed)
            notice = "Home area saved as \(trimmed)."
        } catch {
            self.error = message(error)
        }
    }

    public func clearCity() async {
        do {
            try await api.clearLocation()
            location = LocationSetting(
                city: nil,
                region: nil,
                countryCode: nil,
                source: nil,
                accuracyMetres: nil,
                hasCoordinates: false,
                updatedAt: nil
            )
            city = ""
            notice = "Home area removed; proximity matching is off."
        } catch {
            self.error = message(error)
        }
    }

    public func setDiscoverable(_ discoverable: Bool) async {
        guard var next = privacy else { return }
        next.discoverable = discoverable
        do {
            privacy = try await api.updatePrivacy(next)
            notice = discoverable
                ? "Your profile can appear in discovery."
                : "Your profile and matching presence are hidden from discovery."
        } catch {
            self.error = message(error)
        }
    }

    public func setMatchingOptOut(_ optOut: Bool) async {
        guard var next = privacy else { return }
        next.matchingOptOut = optOut
        do {
            privacy = try await api.updatePrivacy(next)
            notice = optOut
                ? "You are hidden from matching. Connections can still invite you."
                : "You can appear in matching recommendations."
        } catch {
            self.error = message(error)
        }
    }

    public func dismissMessages() {
        error = nil
        notice = nil
    }

    public func message(_ error: Error) -> String {
        (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }

    private func patchRoutine(_ patch: RoutinePatch) async {
        do {
            routine = try await api.updateRoutine(patch)
        } catch {
            self.error = message(error)
        }
    }
}
