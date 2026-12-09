import Foundation

public struct SessionCredentials: Codable, Sendable, Equatable {
    public let userID: UUID
    public let accessToken: String
    public let refreshToken: String
    public let sessionID: UUID
    public let deviceID: UUID
    public var emailVerified: Bool
    public let accessExpiresAt: Date

    public init(
        userID: UUID,
        accessToken: String,
        refreshToken: String,
        sessionID: UUID,
        deviceID: UUID,
        emailVerified: Bool,
        accessExpiresAt: Date
    ) {
        self.userID = userID
        self.accessToken = accessToken
        self.refreshToken = refreshToken
        self.sessionID = sessionID
        self.deviceID = deviceID
        self.emailVerified = emailVerified
        self.accessExpiresAt = accessExpiresAt
    }
}

public extension Locale {
    /// The API accepts a short BCP-47 language tag (maximum 16 characters).
    /// Foundation's identifier can carry longer keyword extensions, which are
    /// presentation preferences rather than the interface language.
    var swoloIdentifier: String {
        String(identifier.split(separator: "@").first?.prefix(16) ?? "en")
    }
}

public struct DeviceInfo: Codable, Sendable, Equatable {
    public let installationID: String
    public let platform: String
    public let appVersion: String
    public let locale: String
    public let timezone: String
    public let pushToken: String?

    public init(
        installationID: String,
        platform: String = "ios",
        appVersion: String,
        locale: String,
        timezone: String,
        pushToken: String? = nil
    ) {
        self.installationID = installationID
        self.platform = platform
        self.appVersion = appVersion
        self.locale = locale
        self.timezone = timezone
        self.pushToken = pushToken
    }

    enum CodingKeys: String, CodingKey {
        case installationID = "installation_id"
        case platform
        case appVersion = "app_version"
        case locale
        case timezone
        case pushToken = "push_token"
    }
}

public struct AuthTokens: Decodable, Sendable {
    public let accessToken: String
    public let refreshToken: String
    public let tokenType: String
    public let expiresIn: Int
    public let sessionID: UUID
    public let deviceID: UUID
    public let emailVerified: Bool

    enum CodingKeys: String, CodingKey {
        case accessToken = "access_token"
        case refreshToken = "refresh_token"
        case tokenType = "token_type"
        case expiresIn = "expires_in"
        case sessionID = "session_id"
        case deviceID = "device_id"
        case emailVerified = "email_verified"
    }
}

public struct VerifyEmailResult: Decodable, Sendable, Equatable {
    public let verified: Bool
    public let emailChanged: Bool

    enum CodingKeys: String, CodingKey {
        case verified
        case emailChanged = "email_changed"
    }
}

public struct RegisterRequest: Encodable, Sendable {
    public let email: String
    public let password: String
    public let dateOfBirth: String
    public let locale: String
    public let timezone: String
    public let acceptedTermsVersion: String
    public let acceptedPrivacyVersion: String
    public let device: DeviceInfo

    public init(
        email: String,
        password: String,
        dateOfBirth: String,
        locale: String,
        timezone: String,
        acceptedTermsVersion: String,
        acceptedPrivacyVersion: String,
        device: DeviceInfo
    ) {
        self.email = email
        self.password = password
        self.dateOfBirth = dateOfBirth
        self.locale = locale
        self.timezone = timezone
        self.acceptedTermsVersion = acceptedTermsVersion
        self.acceptedPrivacyVersion = acceptedPrivacyVersion
        self.device = device
    }

    enum CodingKeys: String, CodingKey {
        case email
        case password
        case dateOfBirth = "date_of_birth"
        case locale
        case timezone
        case acceptedTermsVersion = "accepted_terms_version"
        case acceptedPrivacyVersion = "accepted_privacy_version"
        case device
    }
}

public struct LoginRequest: Encodable, Sendable {
    public let email: String
    public let password: String
    public let device: DeviceInfo

    public init(email: String, password: String, device: DeviceInfo) {
        self.email = email
        self.password = password
        self.device = device
    }

    enum CodingKeys: String, CodingKey {
        case email
        case password
        case device
    }
}

public struct SocialAuthRequest: Encodable, Sendable {
    public let identityToken: String
    public let nonce: String?
    public let dateOfBirth: String?
    public let acceptedTermsVersion: String?
    public let acceptedPrivacyVersion: String?
    public let device: DeviceInfo

    public init(
        identityToken: String,
        nonce: String?,
        dateOfBirth: String?,
        acceptedTermsVersion: String?,
        acceptedPrivacyVersion: String?,
        device: DeviceInfo
    ) {
        self.identityToken = identityToken
        self.nonce = nonce
        self.dateOfBirth = dateOfBirth
        self.acceptedTermsVersion = acceptedTermsVersion
        self.acceptedPrivacyVersion = acceptedPrivacyVersion
        self.device = device
    }

    enum CodingKeys: String, CodingKey {
        case identityToken = "identity_token"
        case nonce
        case dateOfBirth = "date_of_birth"
        case acceptedTermsVersion = "accepted_terms_version"
        case acceptedPrivacyVersion = "accepted_privacy_version"
        case device
    }
}

public struct APIProblem: Error, Decodable, Sendable {
    public let title: String?
    public let status: Int?
    public let code: String?
    public let detail: String?
}
