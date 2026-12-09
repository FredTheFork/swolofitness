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
    /// The API accepts a short BCP-47 language tag (maximum 16 characters),
    /// such as `en-GB`, and refuses the older underscore form.
    ///
    /// Foundation reports identifiers as `en_US` or
    /// `zh-Hant_HK@collation=pinyin`, so the value is converted before it is
    /// sent. When the identifier cannot be represented as a tag, the preferred
    /// language is used, then `en`.
    var swoloIdentifier: String {
        swoloLanguageTag(identifier)
            ?? swoloLanguageTag(Locale.preferredLanguages.first ?? "")
            ?? "en"
    }

    /// Returns a tag the API's pattern accepts, or nil when the value has a
    /// shape it cannot represent.
    private func swoloLanguageTag(_ raw: String) -> String? {
        let base = raw.split(separator: "@", maxSplits: 1).first.map(String.init) ?? raw
        let parts = base.replacingOccurrences(of: "_", with: "-").split(separator: "-")
        guard let language = parts.first, (2...3).contains(language.count) else {
            return nil
        }
        let tag = ([language.lowercased()] + parts.dropFirst().map(String.init))
            .joined(separator: "-")
        guard tag.count <= 16,
              tag.range(
                  of: #"^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$"#,
                  options: .regularExpression
              ) != nil
        else {
            return nil
        }
        return tag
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

public struct APIProblemIssue: Decodable, Sendable, Equatable {
    public let field: String
    public let code: String?
    public let message: String
}

public struct APIProblem: Error, Decodable, Sendable {
    public let title: String?
    public let status: Int?
    public let code: String?
    public let detail: String?
    public let errors: [APIProblemIssue]?
}
