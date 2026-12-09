import Foundation
import SwoloNetworking
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

private struct APIProblem: Decodable {
    let code: String?
    let detail: String?
}

private struct ClubCreateBody: Encodable {
    let name: String
    let description: String
    let privacyMode: String
    let activityNodeIds: [UUID]
    let countryCode: String?
    let city: String?
    let operatingArea: String?
    let rules: String?
    let welcomeMessage: String?
    let beginnerFriendly: Bool?
    let allAbilitiesWelcome: Bool?
    let avatarMediaId: UUID?
    let venueIds: [UUID]?
    let trainerUserIds: [UUID]?
    let contactEmail: String?
    let websiteUrl: String?
}

private struct ClubUpdateBody: Encodable {
    var name: String?
    var description: String?
    var privacyMode: String?
    var activityNodeIds: [UUID]?
    var city: String?
    var operatingArea: String?
    var rules: String?
    var welcomeMessage: String?
    var beginnerFriendly: Bool?
    var allAbilitiesWelcome: Bool?
    var avatarMediaId: UUID?
    var venueIds: [UUID]?
    var trainerUserIds: [UUID]?
    var contactEmail: String?
    var websiteUrl: String?
}

private struct RoleBody: Encodable {
    let role: String
}

private struct InviteBody: Encodable {
    let userId: UUID
    let role: String?
}

private struct PermissionsBody: Encodable {
    let permissions: [ClubPermission]
}

private struct ChannelCreateBody: Encodable {
    let name: String
    let kind: String
    let visibility: String?
    let description: String?
    let allowedRoles: [String]?
}

private struct MessageCreateBody: Encodable {
    let clientMessageId: UUID
    let body: String
    let replyToId: UUID?
}

private struct PostCreateBody: Encodable {
    let body: String
    let kind: String?
    let mediaIds: [UUID]?
}

private struct CommentCreateBody: Encodable {
    let body: String
    let parentCommentId: UUID?
}

private struct ReactionBody: Encodable {
    let reactionType: String
}

private struct BuddyBody: Encodable {
    let buddyUserId: UUID
}

private struct CrewCreateBody: Encodable {
    let name: String
    let description: String?
    let activityNodeId: UUID
    let clubId: UUID?
    let joinPolicy: String?
    let welcomeMessage: String?
    let beginnerFriendly: Bool?
    let allAbilitiesWelcome: Bool?
}

private struct CrewUpdateBody: Encodable {
    var name: String?
    var description: String?
    var activityNodeId: UUID?
    var clubId: UUID?
    var joinPolicy: String?
    var welcomeMessage: String?
    var beginnerFriendly: Bool?
    var allAbilitiesWelcome: Bool?
}

private struct CrewInviteBody: Encodable {
    let inviteeId: UUID
}

private struct CrewAvailabilityInput: Encodable {
    let weekday: Int
    let startLocalTime: String
    let endLocalTime: String
    let timezone: String
    let note: String?
}

private struct CrewAvailabilityBody: Encodable {
    let windows: [CrewAvailabilityInput]
}

public struct CommunityAPI: Sendable {
    private let baseURL: URL
    private let transport: any HTTPTransport
    private let token: @Sendable () async throws -> String
    private let clientVersion: String
    private let language: String

    public init(
        baseURL: URL,
        transport: any HTTPTransport = URLSessionTransport(),
        clientVersion: String,
        language: String = Locale.current.identifier,
        token: @escaping @Sendable () async throws -> String
    ) {
        self.baseURL = baseURL
        self.transport = transport
        self.clientVersion = clientVersion
        self.language = language
        self.token = token
    }

    // MARK: - Taxonomy

    public func taxonomy() async throws -> [CommunityActivity] {
        struct Response: Decodable { let data: [CommunityActivity] }
        let response: Response = try await send(
            path: "v1/taxonomy",
            query: [URLQueryItem(name: "locale", value: "en")]
        )
        return response.data
    }

    // MARK: - Clubs

    public func clubs(
        query text: String = "",
        activityID: UUID? = nil,
        city: String = "",
        sort: String? = nil,
        cursor: String? = nil
    ) async throws -> ClubPage {
        var query: [URLQueryItem] = []
        if !text.isEmpty { query.append(URLQueryItem(name: "q", value: text)) }
        if let activityID { query.append(URLQueryItem(name: "activity_node_id", value: activityID.uuidString)) }
        if !city.isEmpty { query.append(URLQueryItem(name: "city", value: city)) }
        if let sort { query.append(URLQueryItem(name: "sort", value: sort)) }
        if let cursor { query.append(URLQueryItem(name: "cursor", value: cursor)) }
        return try await send(path: "v1/clubs", query: query)
    }

    public func createClub(
        name: String,
        description: String,
        privacyMode: String,
        activityIDs: [UUID],
        city: String,
        operatingArea: String,
        rules: String,
        welcomeMessage: String,
        beginnerFriendly: Bool,
        allAbilitiesWelcome: Bool,
        contactEmail: String,
        websiteURL: String,
        avatarMediaID: UUID?,
        venueIDs: [UUID],
        trainerIDs: [UUID]
    ) async throws -> Club {
        let body = try encoder().encode(
            ClubCreateBody(
                name: name,
                description: description,
                privacyMode: privacyMode,
                activityNodeIds: activityIDs,
                countryCode: nil,
                city: city.isEmpty ? nil : city,
                operatingArea: operatingArea.isEmpty ? nil : operatingArea,
                rules: rules.isEmpty ? nil : rules,
                welcomeMessage: welcomeMessage.isEmpty ? nil : welcomeMessage,
                beginnerFriendly: beginnerFriendly,
                allAbilitiesWelcome: allAbilitiesWelcome,
                avatarMediaId: avatarMediaID,
                venueIds: venueIDs.isEmpty ? nil : venueIDs,
                trainerUserIds: trainerIDs.isEmpty ? nil : trainerIDs,
                contactEmail: contactEmail.isEmpty ? nil : contactEmail,
                websiteUrl: websiteURL.isEmpty ? nil : websiteURL
            )
        )
        return try await send(path: "v1/clubs", method: "POST", body: body, accepting: 201)
    }

    public func club(_ id: UUID) async throws -> Club {
        try await send(path: "v1/clubs/\(id.uuidString.lowercased())")
    }

    public func updateClub(
        _ id: UUID,
        name: String?,
        description: String?,
        privacyMode: String?,
        activityIDs: [UUID]? = nil,
        city: String?,
        operatingArea: String?,
        rules: String?,
        welcomeMessage: String?,
        beginnerFriendly: Bool?,
        allAbilitiesWelcome: Bool?,
        avatarMediaID: UUID? = nil,
        venueIDs: [UUID]? = nil,
        trainerIDs: [UUID]? = nil
    ) async throws -> Club {
        let body = try encoder().encode(
            ClubUpdateBody(
                name: name,
                description: description,
                privacyMode: privacyMode,
                activityNodeIds: activityIDs,
                city: city,
                operatingArea: operatingArea,
                rules: rules,
                welcomeMessage: welcomeMessage,
                beginnerFriendly: beginnerFriendly,
                allAbilitiesWelcome: allAbilitiesWelcome,
                avatarMediaId: avatarMediaID,
                venueIds: venueIDs,
                trainerUserIds: trainerIDs,
                contactEmail: nil,
                websiteUrl: nil
            )
        )
        return try await send(
            path: "v1/clubs/\(id.uuidString.lowercased())",
            method: "PATCH",
            body: body
        )
    }

    public func joinClub(_ id: UUID) async throws -> JoinState {
        try await send(
            path: "v1/clubs/\(id.uuidString.lowercased())/join",
            method: "POST",
            accepting: 202
        )
    }

    public func leaveClub(_ id: UUID) async throws {
        try await sendNoContent(
            path: "v1/clubs/\(id.uuidString.lowercased())/leave",
            method: "POST"
        )
    }

    public func archiveClub(_ id: UUID) async throws {
        try await sendNoContent(
            path: "v1/clubs/\(id.uuidString.lowercased())/archive",
            method: "POST"
        )
    }

    public func clubMembers(_ id: UUID, status: String? = nil) async throws -> ClubMemberPage {
        var query: [URLQueryItem] = []
        if let status { query.append(URLQueryItem(name: "status", value: status)) }
        return try await send(
            path: "v1/clubs/\(id.uuidString.lowercased())/members",
            query: query
        )
    }

    public func clubMemberRequests(_ id: UUID) async throws -> ClubMemberPage {
        try await send(path: "v1/clubs/\(id.uuidString.lowercased())/members/requests")
    }

    public func acceptMember(clubID: UUID, userID: UUID) async throws {
        try await sendNoContent(
            path: "v1/clubs/\(clubID.uuidString.lowercased())/members/\(userID.uuidString.lowercased())/accept",
            method: "POST"
        )
    }

    public func rejectMember(clubID: UUID, userID: UUID) async throws {
        try await sendNoContent(
            path: "v1/clubs/\(clubID.uuidString.lowercased())/members/\(userID.uuidString.lowercased())/reject",
            method: "POST"
        )
    }

    public func removeMember(clubID: UUID, userID: UUID) async throws {
        try await sendNoContent(
            path: "v1/clubs/\(clubID.uuidString.lowercased())/members/\(userID.uuidString.lowercased())",
            method: "DELETE"
        )
    }

    public func setMemberState(clubID: UUID, userID: UUID, state: String) async throws {
        try await sendNoContent(
            path: "v1/clubs/\(clubID.uuidString.lowercased())/members/\(userID.uuidString.lowercased())/\(state)",
            method: "POST"
        )
    }

    public func setMemberRole(clubID: UUID, userID: UUID, role: String) async throws {
        let body = try encoder().encode(RoleBody(role: role))
        try await sendNoContent(
            path: "v1/clubs/\(clubID.uuidString.lowercased())/members/\(userID.uuidString.lowercased())/role",
            method: "PUT",
            body: body
        )
    }

    public func assignBuddy(clubID: UUID, userID: UUID, buddyID: UUID) async throws {
        let body = try encoder().encode(BuddyBody(buddyUserId: buddyID))
        try await sendNoContent(
            path: "v1/clubs/\(clubID.uuidString.lowercased())/members/\(userID.uuidString.lowercased())/buddy",
            method: "POST",
            body: body
        )
    }

    public func inviteToClub(clubID: UUID, userID: UUID, role: String = "member") async throws -> ClubInvitation {
        let body = try encoder().encode(InviteBody(userId: userID, role: role))
        return try await send(
            path: "v1/clubs/\(clubID.uuidString.lowercased())/invitations",
            method: "POST",
            body: body,
            accepting: 201
        )
    }

    public func myClubInvitations() async throws -> [ClubInvitation] {
        let response: ClubInvitationPage = try await send(path: "v1/me/club-invitations")
        return response.data
    }

    public func respondToClubInvitation(_ id: UUID, accept: Bool) async throws {
        try await sendNoContent(
            path: "v1/club-invitations/\(id.uuidString.lowercased())/\(accept ? "accept" : "decline")",
            method: "POST"
        )
    }

    public func clubPermissions(_ id: UUID) async throws -> [ClubPermission] {
        try await send(path: "v1/clubs/\(id.uuidString.lowercased())/permissions")
    }

    public func updateClubPermissions(_ id: UUID, permissions: [ClubPermission]) async throws {
        let body = try encoder().encode(PermissionsBody(permissions: permissions))
        try await sendNoContent(
            path: "v1/clubs/\(id.uuidString.lowercased())/permissions",
            method: "PUT",
            body: body
        )
    }

    public func clubChannels(_ id: UUID) async throws -> [CommunityChannel] {
        let response: CommunityChannelPage = try await send(
            path: "v1/clubs/\(id.uuidString.lowercased())/channels"
        )
        return response.data
    }

    public func createChannel(
        clubID: UUID,
        name: String,
        kind: String,
        visibility: String,
        description: String,
        allowedRoles: [String]
    ) async throws -> CommunityChannel {
        let body = try encoder().encode(
            ChannelCreateBody(
                name: name,
                kind: kind,
                visibility: visibility,
                description: description.isEmpty ? nil : description,
                allowedRoles: allowedRoles.isEmpty ? nil : allowedRoles
            )
        )
        return try await send(
            path: "v1/clubs/\(clubID.uuidString.lowercased())/channels",
            method: "POST",
            body: body,
            accepting: 201
        )
    }

    public func messages(channelID: UUID, beforeSeq: Int? = nil) async throws -> MessagePage {
        var query: [URLQueryItem] = []
        if let beforeSeq { query.append(URLQueryItem(name: "before_seq", value: String(beforeSeq))) }
        return try await send(
            path: "v1/community-channels/\(channelID.uuidString.lowercased())/messages",
            query: query
        )
    }

    public func postMessage(channelID: UUID, body: String) async throws -> CommunityMessage {
        let payload = try encoder().encode(
            MessageCreateBody(clientMessageId: UUID(), body: body, replyToId: nil)
        )
        return try await send(
            path: "v1/community-channels/\(channelID.uuidString.lowercased())/messages",
            method: "POST",
            body: payload,
            accepting: 201
        )
    }

    public func clubPosts(_ id: UUID, cursor: String? = nil) async throws -> PostPage {
        var query: [URLQueryItem] = []
        if let cursor { query.append(URLQueryItem(name: "cursor", value: cursor)) }
        return try await send(
            path: "v1/clubs/\(id.uuidString.lowercased())/posts",
            query: query
        )
    }

    public func createClubPost(
        clubID: UUID,
        body: String,
        kind: String,
        mediaIDs: [UUID] = []
    ) async throws -> CommunityPost {
        let payload = try encoder().encode(
            PostCreateBody(body: body, kind: kind, mediaIds: mediaIDs.isEmpty ? nil : mediaIDs)
        )
        return try await send(
            path: "v1/clubs/\(clubID.uuidString.lowercased())/posts",
            method: "POST",
            body: payload,
            accepting: 201
        )
    }

    public func comments(postID: UUID) async throws -> [CommunityComment] {
        let response: CommentPage = try await send(
            path: "v1/posts/\(postID.uuidString.lowercased())/comments"
        )
        return response.data
    }

    public func addComment(postID: UUID, body: String, parentID: UUID? = nil) async throws -> CommunityComment {
        let payload = try encoder().encode(CommentCreateBody(body: body, parentCommentId: parentID))
        return try await send(
            path: "v1/posts/\(postID.uuidString.lowercased())/comments",
            method: "POST",
            body: payload,
            accepting: 201
        )
    }

    public func react(postID: UUID, reaction: String) async throws {
        let payload = try encoder().encode(ReactionBody(reactionType: reaction))
        try await sendNoContent(
            path: "v1/posts/\(postID.uuidString.lowercased())/reactions",
            method: "POST",
            body: payload
        )
    }

    public func unreact(postID: UUID, reaction: String) async throws {
        try await sendNoContent(
            path: "v1/posts/\(postID.uuidString.lowercased())/reactions/\(reaction)",
            method: "DELETE"
        )
    }

    public func milestones(clubID: UUID) async throws -> [CommunityMilestone] {
        let response: MilestonePage = try await send(
            path: "v1/clubs/\(clubID.uuidString.lowercased())/milestones"
        )
        return response.data
    }

    // MARK: - Crews

    public func crews(
        scope: String? = nil,
        activityID: UUID? = nil,
        clubID: UUID? = nil,
        cursor: String? = nil
    ) async throws -> CrewPage {
        var query: [URLQueryItem] = []
        if let scope { query.append(URLQueryItem(name: "scope", value: scope)) }
        if let activityID { query.append(URLQueryItem(name: "activity_node_id", value: activityID.uuidString)) }
        if let clubID { query.append(URLQueryItem(name: "club_id", value: clubID.uuidString)) }
        if let cursor { query.append(URLQueryItem(name: "cursor", value: cursor)) }
        return try await send(path: "v1/crews", query: query)
    }

    public func createCrew(
        name: String,
        description: String,
        activityID: UUID,
        clubID: UUID?,
        joinPolicy: String,
        welcomeMessage: String,
        beginnerFriendly: Bool,
        allAbilitiesWelcome: Bool
    ) async throws -> Crew {
        let body = try encoder().encode(
            CrewCreateBody(
                name: name,
                description: description.isEmpty ? nil : description,
                activityNodeId: activityID,
                clubId: clubID,
                joinPolicy: joinPolicy,
                welcomeMessage: welcomeMessage.isEmpty ? nil : welcomeMessage,
                beginnerFriendly: beginnerFriendly,
                allAbilitiesWelcome: allAbilitiesWelcome
            )
        )
        return try await send(path: "v1/crews", method: "POST", body: body, accepting: 201)
    }

    public func crew(_ id: UUID) async throws -> Crew {
        try await send(path: "v1/crews/\(id.uuidString.lowercased())")
    }

    public func updateCrew(
        _ id: UUID,
        name: String?,
        description: String?,
        joinPolicy: String?,
        welcomeMessage: String?,
        beginnerFriendly: Bool?,
        allAbilitiesWelcome: Bool?
    ) async throws -> Crew {
        let body = try encoder().encode(
            CrewUpdateBody(
                name: name,
                description: description,
                activityNodeId: nil,
                clubId: nil,
                joinPolicy: joinPolicy,
                welcomeMessage: welcomeMessage,
                beginnerFriendly: beginnerFriendly,
                allAbilitiesWelcome: allAbilitiesWelcome
            )
        )
        return try await send(
            path: "v1/crews/\(id.uuidString.lowercased())",
            method: "PATCH",
            body: body
        )
    }

    public func joinCrew(_ id: UUID) async throws -> JoinState {
        try await send(
            path: "v1/crews/\(id.uuidString.lowercased())/join",
            method: "POST",
            accepting: 202
        )
    }

    public func leaveCrew(_ id: UUID) async throws {
        try await sendNoContent(
            path: "v1/crews/\(id.uuidString.lowercased())/leave",
            method: "POST"
        )
    }

    public func crewMembers(_ id: UUID) async throws -> [CrewMemberRecord] {
        let response: CrewMemberPage = try await send(
            path: "v1/crews/\(id.uuidString.lowercased())/members"
        )
        return response.data
    }

    public func crewRequests(_ id: UUID) async throws -> [CrewMemberRecord] {
        let response: CrewMemberPage = try await send(
            path: "v1/crews/\(id.uuidString.lowercased())/requests"
        )
        return response.data
    }

    public func respondToCrewRequest(crewID: UUID, userID: UUID, accept: Bool) async throws {
        try await sendNoContent(
            path: "v1/crews/\(crewID.uuidString.lowercased())/members/\(userID.uuidString.lowercased())/\(accept ? "accept" : "reject")",
            method: "POST"
        )
    }

    public func removeCrewMember(crewID: UUID, userID: UUID) async throws {
        try await sendNoContent(
            path: "v1/crews/\(crewID.uuidString.lowercased())/members/\(userID.uuidString.lowercased())",
            method: "DELETE"
        )
    }

    public func inviteToCrew(crewID: UUID, userID: UUID) async throws -> CrewInvitation {
        let body = try encoder().encode(CrewInviteBody(inviteeId: userID))
        return try await send(
            path: "v1/crews/\(crewID.uuidString.lowercased())/invitations",
            method: "POST",
            body: body,
            accepting: 201
        )
    }

    public func myCrewInvitations() async throws -> [CrewInvitation] {
        let response: CrewInvitationPage = try await send(path: "v1/me/crew-invitations")
        return response.data
    }

    public func respondToCrewInvitation(_ id: UUID, accept: Bool) async throws {
        try await sendNoContent(
            path: "v1/crew-invitations/\(id.uuidString.lowercased())/\(accept ? "accept" : "decline")",
            method: "POST"
        )
    }

    public func crewChannels(_ id: UUID) async throws -> [CommunityChannel] {
        let response: CommunityChannelPage = try await send(
            path: "v1/crews/\(id.uuidString.lowercased())/channels"
        )
        return response.data
    }

    public func crewAvailability(_ id: UUID) async throws -> [CrewAvailability] {
        let response: CrewAvailabilityPage = try await send(
            path: "v1/crews/\(id.uuidString.lowercased())/availability"
        )
        return response.data
    }

    public func replaceCrewAvailability(_ id: UUID, windows: [CrewAvailability]) async throws -> [CrewAvailability] {
        let body = try encoder().encode(
            CrewAvailabilityBody(
                windows: windows.map {
                    CrewAvailabilityInput(
                        weekday: $0.weekday,
                        startLocalTime: $0.startLocalTime,
                        endLocalTime: $0.endLocalTime,
                        timezone: $0.timezone,
                        note: $0.note
                    )
                }
            )
        )
        let response: CrewAvailabilityPage = try await send(
            path: "v1/crews/\(id.uuidString.lowercased())/availability",
            method: "PUT",
            body: body
        )
        return response.data
    }

    // MARK: - Transport

    private func encoder() -> JSONEncoder {
        let encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .convertToSnakeCase
        return encoder
    }

    private func decoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }

    private func request(
        path: String,
        method: String,
        query: [URLQueryItem],
        body: Data?
    ) async throws -> URLRequest {
        var components = URLComponents(
            url: baseURL.appending(path: path),
            resolvingAgainstBaseURL: false
        )
        if !query.isEmpty { components?.queryItems = query }
        guard let url = components?.url else {
            throw CommunityAPIError(status: 0, code: "invalid_url", detail: nil)
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.httpBody = body
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if body != nil {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        for (name, value) in RequestHeaders.clientHeaders(
            clientVersion: clientVersion,
            language: language
        ) {
            request.setValue(value, forHTTPHeaderField: name)
        }
        request.setValue("Bearer \(try await token())", forHTTPHeaderField: "Authorization")
        return request
    }

    private func send<T: Decodable>(
        path: String,
        method: String = "GET",
        query: [URLQueryItem] = [],
        body: Data? = nil,
        accepting expected: Int = 200
    ) async throws -> T {
        let urlRequest = try await request(path: path, method: method, query: query, body: body)
        let (data, response) = try await transport.data(for: urlRequest)
        guard response.httpStatusCode == expected else {
            throw problem(data: data, response: response)
        }
        return try decoder().decode(T.self, from: data)
    }

    @discardableResult
    private func sendNoContent(
        path: String,
        method: String,
        body: Data? = nil
    ) async throws -> Int {
        let urlRequest = try await request(path: path, method: method, query: [], body: body)
        let (data, response) = try await transport.data(for: urlRequest)
        guard response.httpStatusCode == 204 || response.httpStatusCode == 202 else {
            throw problem(data: data, response: response)
        }
        return response.httpStatusCode
    }

    private func problem(data: Data, response: HTTPURLResponse) -> CommunityAPIError {
        let problem = try? decoder().decode(APIProblem.self, from: data)
        return CommunityAPIError(
            status: response.httpStatusCode,
            code: problem?.code,
            detail: problem?.detail
        )
    }
}
