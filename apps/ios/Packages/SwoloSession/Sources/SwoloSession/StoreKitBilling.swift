import Combine
import Foundation
#if canImport(StoreKit)
import StoreKit

/// Wraps StoreKit 2 enough for the purchase screens. The client never grants an
/// entitlement: it returns Apple's signed transaction and the API verifies it
/// before any order, booking or subscription changes state.
@available(iOS 15.0, *)
@MainActor
public final class StoreKitBilling: ObservableObject {
    public enum BillingError: LocalizedError {
        case unavailable
        case productNotFound
        case cancelled
        case pending
        case unverified
        case failed(String)

        public var errorDescription: String? {
            switch self {
            case .unavailable: return "Purchases are not available on this device."
            case .productNotFound: return "This product is not available in the App Store yet."
            case .cancelled: return "The purchase was cancelled."
            case .pending: return "The purchase is pending approval."
            case .unverified: return "The App Store could not verify this purchase."
            case .failed(let message): return message
            }
        }
    }

    @Published public private(set) var loading = false
    @Published public private(set) var loadError: String?
    private var products: [String: Product] = [:]

    public init() {}

    public var canMakePayments: Bool { AppStore.canMakePayments }

    public func load(productIDs: [String]) async throws {
        let missing = productIDs.filter { products[$0] == nil }
        guard !missing.isEmpty else { return }
        loading = true
        loadError = nil
        defer { loading = false }
        do {
            let loaded = try await Product.products(for: missing)
            for product in loaded {
                products[product.id] = product
            }
            if loaded.isEmpty {
                loadError = "The App Store returned no products for this build."
            }
        } catch {
            loadError = error.localizedDescription
            throw BillingError.failed(error.localizedDescription)
        }
    }

    /// Buys one product and returns the signed transaction JWS. The transaction
    /// is finished only after Apple verified it; the server decides what it
    /// grants.
    public func purchase(storeProductID: String) async throws -> String {
        guard AppStore.canMakePayments else { throw BillingError.unavailable }
        if products[storeProductID] == nil {
            try await load(productIDs: [storeProductID])
        }
        guard let product = products[storeProductID] else {
            throw BillingError.productNotFound
        }
        let result: Product.PurchaseResult
        do {
            result = try await product.purchase()
        } catch {
            throw BillingError.failed(error.localizedDescription)
        }
        switch result {
        case .success(let verification):
            guard case .verified(let transaction) = verification else {
                throw BillingError.unverified
            }
            let jws = verification.jwsRepresentation
            await transaction.finish()
            return jws
        case .pending:
            throw BillingError.pending
        case .userCancelled:
            throw BillingError.cancelled
        default:
            throw BillingError.failed("The App Store returned an unknown result.")
        }
    }

    /// Asks the App Store to resync purchases. Server entitlements are only
    /// refreshed by the verify endpoint, never by this local request.
    public static func restore() async throws {
        do {
            try await AppStore.sync()
        } catch {
            throw BillingError.failed(error.localizedDescription)
        }
    }
}
#endif
