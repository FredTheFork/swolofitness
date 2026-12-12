import Foundation
import SwoloNetworking
import SwoloSession

struct AccountAPIError: Error, LocalizedError, Sendable {
    let status: Int
    let code: String?
    var detail: String? = nil
    var issues: [APIProblemIssue] = []

    var errorDescription: String? {
        if !issues.isEmpty {
            let messages = issues.map { "\($0.field) \($0.message)" }
            return "The request failed: \(messages.joined(separator: "; "))."
        }
        if let detail, !detail.isEmpty, code != "validation_failed" {
            return "The request failed: \(detail)."
        }
        switch status {
        case 0: return "No connection. Check your network and try again."
        case 401, 403: return "Your session ended or the password was not accepted."
        case 409: return "That action conflicts with an existing request."
        case 429: return "Too many requests. Wait a moment and try again."
        default: return "The request failed (HTTP \(status))."
        }
    }
}

struct MeProfileDTO: Codable, Sendable {
    let username: String
    let displayName: String?
}

struct MeDTO: Codable, Sendable {
    let profile: MeProfileDTO
    let emailVerified: Bool
    let onboardingComplete: Bool
    let accountStatus: String
}

struct ProfileSectionsDTO: Codable, Sendable {
    let clubs: Int
    let crews: Int
    let connections: Int
    let posts: Int
    let upcomingActivities: Int
    let completedCommunityEvents: Int
}

struct ProfileDTO: Codable, Sendable {
    let userId: String?
    let username: String?
    let displayName: String
    let bio: String?
    let city: String?
    let region: String?
    let countryCode: String?
    let timezone: String
    let sections: ProfileSectionsDTO?
    let avatarUrl: String?
}

struct ProfilePatch: Codable, Sendable {
    let displayName: String
    let bio: String?
    let city: String?
    let region: String?
    let countryCode: String?
    let timezone: String

    private enum CodingKeys: String, CodingKey {
        case displayName, bio, city, region, countryCode, timezone
    }

    // Synthesized Codable omits nil optionals, which the API reads as "leave
    // unchanged". Explicit nulls are required to clear a saved field.
    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(displayName, forKey: .displayName)
        if let bio { try container.encode(bio, forKey: .bio) } else { try container.encodeNil(forKey: .bio) }
        if let city { try container.encode(city, forKey: .city) } else { try container.encodeNil(forKey: .city) }
        if let region { try container.encode(region, forKey: .region) } else { try container.encodeNil(forKey: .region) }
        if let countryCode { try container.encode(countryCode, forKey: .countryCode) } else { try container.encodeNil(forKey: .countryCode) }
        try container.encode(timezone, forKey: .timezone)
    }
}

struct UsernamePatch: Codable, Sendable {
    let username: String
}

struct MediaUploadRequest: Codable, Sendable {
    let purpose = "avatar"
    let contentType: String
    let byteSize: Int
    let checksumSha256: String
}

struct MediaUploadTicket: Codable, Sendable {
    let mediaId: String
    let uploadUrl: String
    let headers: [String: String]
}

struct AvatarPatch: Codable, Sendable {
    let avatarMediaId: String
}

struct VenueOptionDTO: Codable, Identifiable, Sendable {
    let id: String
    let name: String
    let city: String?
}

struct VenueOptionPageDTO: Codable, Sendable {
    let data: [VenueOptionDTO]
}

struct FavouriteVenuesPatch: Codable, Sendable {
    let venueIds: [String]
}

struct TrainingPreferencesDTO: Codable, Sendable {
    var intensity: String
    var environment: [String]
    var groupSizePreference: String
    var socialIntent: String
    var frequency: String
    var partnerPreference: String
    var communityPreference: String

    static let defaults = TrainingPreferencesDTO(
        intensity: "any",
        environment: [],
        groupSizePreference: "any",
        socialIntent: "both",
        frequency: "weekly",
        partnerPreference: "both",
        communityPreference: "both"
    )
}

struct PrivacyDTO: Codable, Sendable {
    var profileVisibility: String
    var discoverable: Bool
    var followerApprovalRequired: Bool
    var messagingPolicy: String
    var availabilityVisibility: String
    var checkinVisibility: String
    var presenceVisibility: String
    var matchingOptOut: Bool
    var routineLearningEnabled: Bool
}

struct TaxonomyNodeDTO: Codable, Sendable, Identifiable {
    let id: String
    let name: String
    let nodeType: String
    let isActive: Bool
}

struct TaxonomyDTO: Codable, Sendable {
    let data: [TaxonomyNodeDTO]
}

struct ActivityInterestDTO: Codable, Sendable {
    let activityNodeId: String
    let experienceLevel: String
    let isFavourite: Bool
}

struct ActivitiesDTO: Codable, Sendable {
    let data: [ActivityInterestDTO]
}

struct AccountSessionDTO: Codable, Sendable, Identifiable {
    let id: String
    let platform: String
    let appVersion: String
    let createdAt: String
    let lastUsedAt: String
    let current: Bool
}

struct SessionsDTO: Codable, Sendable {
    let data: [AccountSessionDTO]
}

struct ConsentDTO: Codable, Sendable {
    let consentType: String
    let version: String
    let granted: Bool
}

struct ConsentsDTO: Codable, Sendable {
    let data: [ConsentDTO]
}

struct ConsentPatch: Codable, Sendable {
    let consentType: String
    let version: String
    let granted: Bool
}

struct CategoryPreferenceDTO: Codable, Sendable, Identifiable {
    var id: String { category }
    let category: String
    var push: Bool
    var email: Bool
    var inApp: Bool
    var frequency: String = "instant"
}

struct QuietHoursDTO: Codable, Sendable {
    var enabled: Bool
    var startLocalTime: String
    var endLocalTime: String
    var timezone: String
}

struct NotificationPreferencesDTO: Codable, Sendable {
    var categories: [CategoryPreferenceDTO]
    var quietHours: QuietHoursDTO
    var pushPreview: Bool = true
}

struct SafetyProfileDTO: Codable, Identifiable, Sendable {
    let userId: UUID
    let username: String
    let displayName: String
    let avatarUrl: String?
    var id: UUID { userId }
}

struct BlockedMemberDTO: Codable, Identifiable, Sendable {
    let profile: SafetyProfileDTO
    let blockedAt: String
    let reason: String?
    var id: UUID { profile.userId }
}

struct BlockedPageDTO: Codable, Sendable { let data: [BlockedMemberDTO] }

struct ReportPatch: Codable, Sendable {
    let targetType: String
    let targetId: String
    let reason: String
    let detail: String?
}

struct ReportCreatedDTO: Codable, Sendable { let id: String; let status: String }

struct TrustedContactDTO: Codable, Identifiable, Sendable {
    let id: UUID
    let name: String
    let relationship: String?
    let email: String?
    let phone: String?
    let consentConfirmed: Bool
    let createdAt: String
}

struct TrustedContactPageDTO: Codable, Sendable { let data: [TrustedContactDTO] }

struct TrustedContactPatch: Codable, Sendable {
    let name: String
    let relationship: String?
    let email: String?
    let phone: String?
}

struct AppealDTO: Codable, Identifiable, Sendable {
    let id: UUID
    let decisionId: UUID
    let state: String
    let body: String
    let resolutionNote: String?
    let createdAt: String
}

struct AppealPageDTO: Codable, Sendable { let data: [AppealDTO] }

struct AppealPatch: Codable, Sendable {
    let decisionId: String
    let body: String
}

struct PrivacyRequestDTO: Codable, Identifiable, Sendable {
    let id: UUID
    let kind: String
    let body: String
    let state: String
    let createdAt: String
    let resolvedAt: String?
}

struct PrivacyRequestPageDTO: Codable, Sendable { let data: [PrivacyRequestDTO] }

struct PrivacyRequestPatch: Codable, Sendable {
    let kind: String
    let body: String
}

struct NotificationDeliveryDTO: Codable, Sendable {
    let channel: String
    let state: String
    let attempts: Int
    let lastError: String?
    let updatedAt: String?
}

struct NotificationItemDTO: Codable, Identifiable, Sendable {
    let id: UUID
    let type: String
    let category: String?
    let subjectType: String?
    let subjectId: UUID?
    let payload: [String: String]
    let deepLink: String
    let readAt: String?
    let createdAt: String
    let deliveries: [NotificationDeliveryDTO]
}

struct NotificationCursorDTO: Codable, Sendable {
    let nextCursor: String?
    let hasMore: Bool
    let limit: Int
}

struct NotificationPageDTO: Codable, Sendable {
    let data: [NotificationItemDTO]
    let page: NotificationCursorDTO
}

struct UnreadCountDTO: Codable, Sendable { let unread: Int }

struct ExportCreatedDTO: Codable, Sendable {
    let exportId: String
}

struct ExportStatusDTO: Codable, Sendable {
    let state: String
    let downloadUrl: String?
    let expiresAt: String?
}

struct DeletionScheduledDTO: Codable, Sendable {
    let scheduledFor: String
}

struct DeleteAccountPatch: Sendable {
    /// A password for a password account, or a fresh provider credential.
    let passwordOrProviderToken: String?
    /// Confirms intent for a social-only account. The server compares it to the
    /// signed-in username, so deletion never needs a password that does not exist.
    let confirmUsername: String?
    let immediate: Bool
    let reasonCode: String
}

extension DeleteAccountPatch: Encodable {
    private enum CodingKeys: String, CodingKey {
        case passwordOrProviderToken
        case confirmUsername
        case immediate
        case reasonCode
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        if let passwordOrProviderToken, !passwordOrProviderToken.isEmpty {
            try container.encode(passwordOrProviderToken, forKey: .passwordOrProviderToken)
        }
        if let confirmUsername, !confirmUsername.isEmpty {
            try container.encode(confirmUsername, forKey: .confirmUsername)
        }
        try container.encode(immediate, forKey: .immediate)
        try container.encode(reasonCode, forKey: .reasonCode)
    }
}

// MARK: - Legal, invites, store purchases and report reasons

struct LegalDocumentDTO: Codable, Sendable {
    let version: String?
    let url: String?
    let path: String
    let published: Bool
}

struct LegalSupportDTO: Codable, Sendable {
    let email: String?
    let url: String?
    let path: String
    let published: Bool
}

struct LegalResponseDTO: Codable, Sendable {
    let terms: LegalDocumentDTO
    let privacy: LegalDocumentDTO
    let communityGuidelines: LegalDocumentDTO
    let support: LegalSupportDTO
    let accountDeletion: LegalDocumentDTO
    let minimumAge: Int
}

struct InviteDTO: Codable, Identifiable, Sendable {
    let id: String
    let code: String
    let shareUrl: String
    let deepLink: String
    let maxUses: Int
    let uses: Int
    let remainingUses: Int
    let expiresAt: String
    let revokedAt: String?
    let createdAt: String
}

struct InvitePageDTO: Codable, Sendable {
    let data: [InviteDTO]
}

struct InviteCreatePatch: Codable, Sendable {
    let maxUses: Int
    let expiresInDays: Int
}

struct MoneyDTO: Codable, Sendable {
    let amountMinor: Int
    let currency: String
}

struct StoreProductDTO: Codable, Sendable {
    let id: String
    let ownerType: String
    let ownerId: String
    let kind: String
    let name: String
    let price: MoneyDTO
    let purchaseRail: String
    let storeProductId: String?
    let isActive: Bool
}

struct StoreOrderDTO: Codable, Sendable {
    let id: String
    let productId: String
    let bookingId: String?
    let amount: MoneyDTO
    let state: String
    let purchaseRail: String
    let platform: String?
    let createdAt: String
}

struct ReportReasonDTO: Codable, Identifiable, Sendable {
    let code: String
    let label: String
    var id: String { code }
}

struct ReportReasonsDTO: Codable, Sendable {
    let reasons: [ReportReasonDTO]
    let targetTypes: [String]
}

/// Small authenticated JSON client for Phase 4 account surfaces. It never holds
/// credentials; every request asks `SessionManager` for a current access token.
struct AccountAPIClient: @unchecked Sendable {
    private let baseURL: URL
    private let clientVersion: String
    private let language: String
    private let token: @Sendable () async throws -> String
    private let session: URLSession
    private let encoder: JSONEncoder
    private let decoder: JSONDecoder

    init(
        baseURL: URL,
        clientVersion: String,
        language: String = Locale.current.swoloIdentifier,
        session: URLSession = .shared,
        token: @escaping @Sendable () async throws -> String
    ) {
        self.baseURL = baseURL
        self.clientVersion = clientVersion
        self.language = language
        self.session = session
        self.token = token
        let encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .convertToSnakeCase
        self.encoder = encoder
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        self.decoder = decoder
    }

    func me() async throws -> MeDTO {
        try await send(path: "v1/me", method: "GET")
    }

    func resendVerification(email: String) async throws {
        var request = URLRequest(url: baseURL.appending(path: "v1/auth/verify-email/resend"))
        request.httpMethod = "POST"
        request.httpBody = try encoder.encode(["email": email])
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        for (name, value) in RequestHeaders.clientHeaders(
            clientVersion: clientVersion,
            language: language
        ) {
            request.setValue(value, forHTTPHeaderField: name)
        }
        let (_, response) = try await session.data(for: request)
        guard (200..<300).contains(response.httpStatusCode) else {
            throw AccountAPIError(status: response.httpStatusCode, code: nil)
        }
    }

    func profile(username: String) async throws -> ProfileDTO {
        try await send(path: "v1/profiles/\(username)", method: "GET")
    }

    func privacy() async throws -> PrivacyDTO {
        try await send(path: "v1/me/privacy", method: "GET")
    }

    func preferences() async throws -> TrainingPreferencesDTO {
        try await send(path: "v1/me/preferences", method: "GET")
    }

    func savePreferences(_ preferences: TrainingPreferencesDTO) async throws {
        _ = try await sendData(
            path: "v1/me/preferences",
            method: "PUT",
            body: try encoder.encode(preferences)
        )
    }

    func savePrivacy(_ privacy: PrivacyDTO) async throws {
        _ = try await sendData(
            path: "v1/me/privacy",
            method: "PUT",
            body: try encoder.encode(privacy)
        )
    }

    func createAvatarTicket(
        contentType: String,
        byteSize: Int,
        checksumSha256: String
    ) async throws -> MediaUploadTicket {
        try await sendIdempotent(
            path: "v1/media/uploads",
            method: "POST",
            body: try encoder.encode(
                MediaUploadRequest(
                    contentType: contentType,
                    byteSize: byteSize,
                    checksumSha256: checksumSha256
                )
            ),
            accepting: 201
        )
    }

    func uploadAvatar(ticket: MediaUploadTicket, data: Data, contentType: String) async throws {
        guard let url = URL(string: ticket.uploadUrl) else {
            throw AccountAPIError(status: 500, code: "invalid_upload_url")
        }
        var request = URLRequest(url: url)
        request.httpMethod = "PUT"
        request.httpBody = data
        request.setValue(contentType, forHTTPHeaderField: "Content-Type")
        for (name, value) in ticket.headers {
            request.setValue(value, forHTTPHeaderField: name)
        }
        let (_, response) = try await session.data(for: request)
        guard (200..<300).contains(response.httpStatusCode) else {
            throw AccountAPIError(status: response.httpStatusCode, code: nil)
        }
    }

    func searchVenues(query: String) async throws -> VenueOptionPageDTO {
        var components = URLComponents(
            url: baseURL.appending(path: "v1/venues"),
            resolvingAgainstBaseURL: false
        )
        components?.queryItems = [
            URLQueryItem(name: "q", value: query),
            URLQueryItem(name: "limit", value: "8"),
        ]
        guard let url = components?.url else {
            throw AccountAPIError(status: 500, code: "invalid_query")
        }
        let data = try await sendData(url: url, method: "GET")
        return try decoder.decode(VenueOptionPageDTO.self, from: data)
    }

    func favouriteVenues() async throws -> [VenueOptionDTO] {
        let page: VenueOptionPageDTO = try await send(
            path: "v1/me/favourite-venues",
            method: "GET"
        )
        return page.data
    }

    func setFavouriteVenues(_ venueIDs: [String]) async throws {
        _ = try await sendData(
            path: "v1/me/favourite-venues",
            method: "PUT",
            body: try encoder.encode(FavouriteVenuesPatch(venueIds: venueIDs)),
            accepting: 204
        )
    }

    func completeAvatar(mediaID: String) async throws {
        _ = try await sendData(
            path: "v1/media/\(mediaID)/complete",
            method: "POST",
            accepting: 202
        )
    }

    func setAvatar(mediaID: String) async throws {
        _ = try await sendData(
            path: "v1/me/profile",
            method: "PATCH",
            body: try encoder.encode(AvatarPatch(avatarMediaId: mediaID))
        )
    }

    func updateProfile(_ patch: ProfilePatch) async throws {
        _ = try await sendData(
            path: "v1/me/profile",
            method: "PATCH",
            body: try encoder.encode(patch)
        )
    }

    func changeUsername(_ username: String) async throws {
        _ = try await sendData(
            path: "v1/me/username",
            method: "PUT",
            body: try encoder.encode(UsernamePatch(username: username))
        )
    }

    func taxonomy() async throws -> TaxonomyDTO {
        try await sendPublic(path: "v1/taxonomy")
    }

    func activities() async throws -> ActivitiesDTO {
        try await send(path: "v1/me/activities", method: "GET")
    }

    func setActivities(_ activities: ActivitiesDTO) async throws {
        _ = try await sendData(
            path: "v1/me/activities",
            method: "PUT",
            body: try encoder.encode(activities)
        )
    }

    func sessions() async throws -> SessionsDTO {
        try await send(path: "v1/me/sessions", method: "GET")
    }

    func revokeSession(_ id: String) async throws {
        _ = try await sendData(path: "v1/me/sessions/\(id)", method: "DELETE")
    }

    func consents() async throws -> ConsentsDTO {
        try await send(path: "v1/me/consents", method: "GET")
    }

    func setConsent(_ patch: ConsentPatch) async throws {
        _ = try await sendData(
            path: "v1/me/consents",
            method: "PUT",
            body: try encoder.encode(patch)
        )
    }

    func notificationPreferences() async throws -> NotificationPreferencesDTO {
        try await send(path: "v1/notifications/preferences", method: "GET")
    }

    func saveNotificationPreferences(_ preferences: NotificationPreferencesDTO) async throws {
        _ = try await sendData(
            path: "v1/notifications/preferences",
            method: "PUT",
            body: try encoder.encode(preferences)
        )
    }

    func report(_ patch: ReportPatch) async throws -> ReportCreatedDTO {
        try await send(
            path: "v1/reports",
            method: "POST",
            body: try encoder.encode(patch),
            accepting: 201
        )
    }

    func blockedMembers() async throws -> BlockedPageDTO {
        try await send(path: "v1/me/blocks", method: "GET")
    }

    func block(_ userId: UUID) async throws {
        _ = try await sendData(
            path: "v1/blocks/\(userId.uuidString.lowercased())",
            method: "POST"
        )
    }

    func follow(_ userId: UUID) async throws {
        _ = try await sendData(
            path: "v1/users/\(userId.uuidString.lowercased())/follow",
            method: "POST"
        )
    }

    func unblock(_ userId: UUID) async throws {
        _ = try await sendData(
            path: "v1/blocks/\(userId.uuidString.lowercased())",
            method: "DELETE",
            accepting: 204
        )
    }

    func trustedContacts() async throws -> TrustedContactPageDTO {
        try await send(path: "v1/safety/trusted-contacts", method: "GET")
    }

    func addTrustedContact(_ patch: TrustedContactPatch) async throws -> TrustedContactDTO {
        try await send(
            path: "v1/safety/trusted-contacts",
            method: "POST",
            body: try encoder.encode(patch),
            accepting: 201
        )
    }

    func deleteTrustedContact(_ id: UUID) async throws {
        _ = try await sendData(
            path: "v1/safety/trusted-contacts/\(id.uuidString.lowercased())",
            method: "DELETE",
            accepting: 204
        )
    }

    func shareEventSafety(eventId: UUID, contactId: UUID) async throws {
        struct Body: Encodable { let trustedContactId: UUID }
        _ = try await sendData(
            path: "v1/events/\(eventId.uuidString.lowercased())/safety-share",
            method: "POST",
            body: try encoder.encode(Body(trustedContactId: contactId)),
            accepting: 201
        )
    }

    func revokeEventSafety(eventId: UUID) async throws {
        _ = try await sendData(
            path: "v1/events/\(eventId.uuidString.lowercased())/safety-share",
            method: "DELETE",
            accepting: 204
        )
    }

    func appeals() async throws -> AppealPageDTO {
        try await send(path: "v1/appeals", method: "GET")
    }

    func createAppeal(_ patch: AppealPatch) async throws -> AppealDTO {
        try await send(
            path: "v1/appeals",
            method: "POST",
            body: try encoder.encode(patch),
            accepting: 201
        )
    }

    func privacyRequests() async throws -> PrivacyRequestPageDTO {
        try await send(path: "v1/privacy/requests", method: "GET")
    }

    func createPrivacyRequest(_ patch: PrivacyRequestPatch) async throws -> PrivacyRequestDTO {
        try await send(
            path: "v1/privacy/requests",
            method: "POST",
            body: try encoder.encode(patch),
            accepting: 202
        )
    }

    func registerDevice(_ device: DeviceInfo) async throws {
        _ = try await sendData(
            path: "v1/devices",
            method: "POST",
            body: try encoder.encode(device)
        )
    }

    func notifications() async throws -> NotificationPageDTO {
        try await send(path: "v1/notifications", method: "GET")
    }

    func unreadNotificationCount() async throws -> UnreadCountDTO {
        try await send(path: "v1/notifications/unread-count", method: "GET")
    }

    func markNotificationRead(_ id: UUID) async throws {
        _ = try await sendData(
            path: "v1/notifications/\(id.uuidString.lowercased())/read",
            method: "POST",
            accepting: 204
        )
    }

    func markAllNotificationsRead() async throws {
        _ = try await sendData(path: "v1/notifications/read-all", method: "POST", accepting: 204)
    }

    func requestExport() async throws -> ExportCreatedDTO {
        try await sendIdempotent(
            path: "v1/me/export",
            method: "POST",
            body: Data("{}".utf8),
            accepting: 202
        )
    }

    func exportStatus(_ id: String) async throws -> ExportStatusDTO {
        try await send(path: "v1/me/export/\(id)", method: "GET")
    }

    func deactivate() async throws {
        _ = try await sendData(path: "v1/me/deactivate", method: "POST", accepting: 204)
    }

    func deleteAccount(
        password: String?,
        confirmUsername: String?,
        immediate: Bool
    ) async throws -> DeletionScheduledDTO {
        try await sendIdempotent(
            path: "v1/me/delete",
            method: "POST",
            body: try encoder.encode(
                DeleteAccountPatch(
                    passwordOrProviderToken: password,
                    confirmUsername: confirmUsername,
                    immediate: immediate,
                    reasonCode: "user_request"
                )
            ),
            accepting: 202
        )
    }

    /// A public profile lookup by member id. Notification and share links carry
    /// an id, so every avatar can resolve even when the username is unknown.
    func profile(userId: UUID) async throws -> ProfileDTO {
        try await send(path: "v1/profiles/id/\(userId.uuidString.lowercased())", method: "GET")
    }

    func legal() async throws -> LegalResponseDTO {
        try await sendPublic(path: "v1/legal")
    }

    func reportReasons() async throws -> ReportReasonsDTO {
        try await sendPublic(path: "v1/reports/reasons")
    }

    func createInvite(maxUses: Int = 1, expiresInDays: Int = 30) async throws -> InviteDTO {
        try await send(
            path: "v1/invites",
            method: "POST",
            body: try encoder.encode(
                InviteCreatePatch(maxUses: maxUses, expiresInDays: expiresInDays)
            ),
            accepting: 201
        )
    }

    func invites() async throws -> InvitePageDTO {
        try await send(path: "v1/invites/me", method: "GET")
    }

    func acceptInvite(code: String) async throws {
        struct Body: Encodable { let code: String }
        _ = try await sendData(
            path: "v1/invites/accept",
            method: "POST",
            body: try encoder.encode(Body(code: code))
        )
    }

    func revokeInvite(_ id: String) async throws {
        _ = try await sendData(
            path: "v1/invites/\(id)",
            method: "DELETE",
            accepting: 204
        )
    }

    func product(id: String, platform: String = "ios") async throws -> StoreProductDTO {
        try await send(
            path: "v1/products/\(id)",
            method: "GET",
            query: [URLQueryItem(name: "platform", value: platform)]
        )
    }

    func order(id: String) async throws -> StoreOrderDTO {
        try await send(path: "v1/orders/\(id)", method: "GET")
    }

    /// Sends a StoreKit signed transaction to the server. The server verifies
    /// the signature, product and expiry; the client never grants an entitlement.
    func verifyStorePurchase(
        provider: String,
        receipt: String,
        productId: String
    ) async throws {
        struct Body: Encodable {
            let provider: String
            let receipt: String
            let productId: String
        }
        _ = try await sendData(
            path: "v1/store/verify",
            method: "POST",
            body: try encoder.encode(
                Body(provider: provider, receipt: receipt, productId: productId)
            )
        )
    }

    /// Reuses one key for a single automatic retry so a lost response cannot
    /// create a duplicate export or deletion request.
    private func sendIdempotent<T: Decodable>(
        path: String,
        method: String,
        body: Data?,
        accepting expected: Int
    ) async throws -> T {
        let key = UUID().uuidString
        var lastError: Error? = nil
        for attempt in 0..<2 {
            do {
                return try await send(
                    path: path,
                    method: method,
                    body: body,
                    headers: ["Idempotency-Key": key],
                    accepting: expected
                )
            } catch {
                lastError = error
                let retryable: Bool
                if let apiError = error as? AccountAPIError {
                    retryable = apiError.status == 0 || apiError.status >= 500
                } else {
                    retryable = true
                }
                if attempt == 1 || !retryable { throw error }
            }
        }
        throw lastError ?? AccountAPIError(status: 0, code: "request_failed")
    }

    private func send<T: Decodable>(
        path: String,
        method: String,
        query: [URLQueryItem] = [],
        body: Data? = nil,
        headers: [String: String] = [:],
        accepting expected: Int = 200
    ) async throws -> T {
        var url = baseURL.appending(path: path)
        if !query.isEmpty {
            var components = URLComponents(url: url, resolvingAgainstBaseURL: false)
            components?.queryItems = query
            guard let resolved = components?.url else {
                throw AccountAPIError(status: 0, code: "invalid_url")
            }
            url = resolved
        }
        let data = try await sendData(
            url: url,
            method: method,
            body: body,
            headers: headers,
            accepting: expected
        )
        return try decoder.decode(T.self, from: data)
    }

    private func sendPublic<T: Decodable>(path: String) async throws -> T {
        var request = URLRequest(url: baseURL.appending(path: path))
        request.httpMethod = "GET"
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        for (name, value) in RequestHeaders.clientHeaders(
            clientVersion: clientVersion,
            language: language
        ) {
            request.setValue(value, forHTTPHeaderField: name)
        }
        let (data, response) = try await session.data(for: request)
        guard (200..<300).contains(response.httpStatusCode) else {
            let problem = try? decoder.decode(APIProblem.self, from: data)
            throw AccountAPIError(
                status: response.httpStatusCode,
                code: problem?.code,
                detail: problem?.detail,
                issues: problem?.errors ?? []
            )
        }
        return try decoder.decode(T.self, from: data)
    }

    @discardableResult
    private func sendData(
        path: String,
        method: String,
        body: Data? = nil,
        headers: [String: String] = [:],
        accepting expected: Int? = nil
    ) async throws -> Data {
        try await sendData(
            url: baseURL.appending(path: path),
            method: method,
            body: body,
            headers: headers,
            accepting: expected
        )
    }

    /// Any 2xx code is success. `accepting` records the contract's success
    /// status for the call site; it does not decide failure, because pinning
    /// one code turned a valid 201 create into a failed request.
    @discardableResult
    private func sendData(
        url: URL,
        method: String,
        body: Data? = nil,
        headers: [String: String] = [:],
        accepting expected: Int? = nil
    ) async throws -> Data {
        let accessToken: String
        do {
            accessToken = try await token()
        } catch {
            throw AccountAPIError(status: 401, code: "unauthenticated")
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.httpBody = body
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        headers.forEach { request.setValue($0.value, forHTTPHeaderField: $0.key) }
        if body != nil {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        for (name, value) in RequestHeaders.clientHeaders(
            clientVersion: clientVersion,
            language: language
        ) {
            request.setValue(value, forHTTPHeaderField: name)
        }
        let (data, response) = try await session.data(for: request)
        guard (200..<300).contains(response.httpStatusCode) else {
            let problem = try? decoder.decode(APIProblem.self, from: data)
            throw AccountAPIError(
                status: response.httpStatusCode,
                code: problem?.code,
                detail: problem?.detail,
                issues: problem?.errors ?? []
            )
        }
        return data
    }
}
