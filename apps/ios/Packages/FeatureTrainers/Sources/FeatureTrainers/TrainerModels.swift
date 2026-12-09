import Foundation

public struct TrainerMoney: Codable, Sendable, Hashable {
    public let amountMinor: Int
    public let currency: String

    public init(amountMinor: Int, currency: String) {
        self.amountMinor = amountMinor
        self.currency = currency
    }

    public var label: String {
        let formatter = NumberFormatter()
        formatter.numberStyle = .currency
        formatter.currencyCode = currency
        return formatter.string(from: NSNumber(value: Double(amountMinor) / 100)) ?? "\(currency) \(amountMinor / 100)"
    }
}

public struct TrainerActivity: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let name: String
    public let slug: String?
    public let nodeType: String?
}

public struct TrainerReviewSummary: Codable, Sendable, Hashable {
    public let count: Int
    public let average: Double?
}

public struct TrainerQualification: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let title: String
    public let issuer: String
    public let status: String
    public let expiresAt: String?
}

public struct TrainerService: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let trainerId: String
    public let kind: String
    public let title: String
    public let description: String?
    public let durationMinutes: Int
    public let capacity: Int
    public let price: TrainerMoney?
    public let purchaseRail: String?
    public let cancellationPolicy: String?
    public let beginnerFriendly: Bool
    public let experienceLevel: String?
    public let trainingEnvironment: String?
    public let photoUrl: String?
    public let isActive: Bool
    public let activity: TrainerActivity?
}

public struct TrainerSession: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let serviceId: String
    public let serviceTitle: String?
    public let professionalName: String?
    public let startsAt: String
    public let endsAt: String
    public let capacity: Int
    public let booked: Int
    public let spacesRemaining: Int
    public let price: TrainerMoney?
    public let venueId: String?
}

public struct TrainerProfile: Codable, Sendable, Identifiable, Hashable {
    public var id: String { userId }
    public let userId: String
    public let username: String
    public let displayName: String
    public let professionalName: String
    public let headline: String?
    public let bio: String?
    public let status: String
    public let statusReason: String?
    public let verified: Bool
    public let verifiedAt: String?
    public let verifiedUntil: String?
    public let verificationExpired: Bool
    public let experienceYears: Int?
    public let operatingCity: String?
    public let operatingCountryCode: String?
    public let businessName: String?
    public let businessEmail: String?
    public let businessPhone: String?
    public let operatingAreas: [String]
    public let avatarUrl: String?
    public let specialities: [TrainerActivity]
    public let qualifications: [TrainerQualification]
    public let services: [TrainerService]
    public let upcomingSessions: [TrainerSession]
    public let reviews: TrainerReviewSummary
}

public struct TrainerPageMeta: Codable, Sendable, Hashable {
    public let nextCursor: String?
    public let hasMore: Bool
    public let limit: Int
}

public struct TrainerPage: Codable, Sendable {
    public let data: [TrainerProfile]
    public let page: TrainerPageMeta
}

public struct TrainerReview: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let bookingId: String
    public let rating: Int
    public let body: String?
    public let createdAt: String
}

public struct TrainerReviewsPage: Codable, Sendable {
    public let data: [TrainerReview]
    public let summary: TrainerReviewSummary
}

public struct TrainerSlot: Codable, Sendable, Identifiable, Hashable {
    public var id: String { startsAt }
    public let startsAt: String
    public let endsAt: String
    public let timezone: String
}

public struct TrainerSlotsPage: Codable, Sendable {
    public let serviceId: String
    public let durationMinutes: Int
    public let data: [TrainerSlot]
}

public struct TrainerSummary: Codable, Sendable, Identifiable, Hashable {
    public var id: String { userId }
    public let userId: String
    public let username: String
    public let displayName: String
    public let avatarUrl: String?
    public let verifiedProfessional: Bool
}

public struct TrainerBooking: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let serviceId: String
    public let sessionId: String?
    public let trainer: TrainerSummary?
    public let client: TrainerSummary?
    public let startsAt: String
    public let endsAt: String
    public let status: String
    public let price: TrainerMoney
    public let orderId: String?
    public let serviceKind: String
    public let waitlistPosition: Int?
    public let clientNote: String?
    public let cancellationReason: String?
}

public struct TrainerBookingPage: Codable, Sendable {
    public let data: [TrainerBooking]
    public let page: TrainerPageMeta
}

public struct TrainerEntitlement: Codable, Sendable, Identifiable, Hashable {
    public var id: String { key }
    public let key: String
    public let active: Bool
    public let startsAt: String?
    public let endsAt: String?
}

public struct TrainerSubscription: Codable, Sendable, Hashable {
    public let productId: String
    public let state: String
    public let currentPeriodEnd: String?
}

public struct TrainerSubscriptionState: Codable, Sendable {
    public let subscription: TrainerSubscription?
    public let entitlements: [TrainerEntitlement]
}

public struct TrainerPayout: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let periodStart: String
    public let periodEnd: String
    public let gross: TrainerMoney
    public let commission: TrainerMoney
    public let net: TrainerMoney
    public let state: String
}

public struct TrainerPayoutPage: Codable, Sendable {
    public let data: [TrainerPayout]
}

public struct TrainerApplicationInput: Codable, Sendable {
    public let professionalName: String
    public let bio: String
    public let headline: String?
    public let specialities: [String]
    public let experienceYears: Int
    public let operatingCountryCode: String
    public let operatingCity: String?
    public let businessName: String?
    public let businessEmail: String?
    public let businessPhone: String?
    public let operatingAreas: [String]
    public let professionalTermsAccepted: Bool

    public init(
        professionalName: String,
        bio: String,
        headline: String?,
        specialities: [String],
        experienceYears: Int,
        operatingCountryCode: String,
        operatingCity: String?,
        businessName: String?,
        businessEmail: String?,
        businessPhone: String?,
        operatingAreas: [String]
    ) {
        self.professionalName = professionalName
        self.bio = bio
        self.headline = headline
        self.specialities = specialities
        self.experienceYears = experienceYears
        self.operatingCountryCode = operatingCountryCode
        self.operatingCity = operatingCity
        self.businessName = businessName
        self.businessEmail = businessEmail
        self.businessPhone = businessPhone
        self.operatingAreas = operatingAreas
        professionalTermsAccepted = true
    }
}

public struct TrainerServiceInput: Codable, Sendable {
    public let kind: String
    public let activityNodeId: String
    public let title: String
    public let description: String?
    public let durationMinutes: Int
    public let capacity: Int
    public let price: TrainerMoney?
    public let cancellationPolicy: String
    public let beginnerFriendly: Bool
    public let experienceLevel: String
}

public struct TrainerSessionInput: Codable, Sendable {
    public let serviceId: String
    public let startsAt: String
    public let capacity: Int?
    public let recurrence: String?
    public let repeatWeeks: Int?
}

public struct TrainerAvailabilityInput: Codable, Sendable {
    public let windows: [TrainerAvailabilityWindow]
}

public struct TrainerAvailabilityWindow: Codable, Sendable {
    public let weekday: Int
    public let startLocalTime: String
    public let endLocalTime: String
    public let timezone: String
}
