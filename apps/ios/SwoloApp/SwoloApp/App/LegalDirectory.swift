import Foundation
import SwiftUI

/// One published legal or support destination. Only documents whose URL is
/// configured on the server are shown, so the app never opens a dead page or a
/// placeholder domain.
struct LegalLink: Identifiable, Hashable {
    let id: String
    let title: String
    let detail: String
    let url: URL
}

/// Loads `GET /v1/legal` once and shares the result between the sign-up screen,
/// Settings and the legal sheet. The response is public, so this works before a
/// member signs in as well as after.
@MainActor
final class LegalDirectory: ObservableObject {
    static let shared = LegalDirectory()

    enum State: Equatable {
        case idle
        case loading
        case loaded
        case failed(String)
    }

    @Published private(set) var state: State = .idle
    @Published private(set) var links: [LegalLink] = []
    @Published private(set) var unpublished: [String] = []
    @Published private(set) var supportEmail: String?

    private var baseURL: URL?
    private var clientVersion = "0.1.0"
    private let session: URLSession

    init(session: URLSession = .shared) {
        self.session = session
    }

    func configure(baseURL: URL, clientVersion: String) {
        self.baseURL = baseURL
        self.clientVersion = clientVersion
    }

    func load(force: Bool = false) async {
        guard let baseURL else {
            state = .failed("This build is not configured.")
            return
        }
        if !force, state == .loaded { return }
        state = .loading
        var request = URLRequest(url: baseURL.appending(path: "v1/legal"))
        request.httpMethod = "GET"
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(clientVersion, forHTTPHeaderField: "X-Client-Version")
        request.setValue("ios", forHTTPHeaderField: "X-Platform")
        request.setValue(Locale.current.identifier, forHTTPHeaderField: "Accept-Language")
        do {
            let (data, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
                state = .failed("The legal documents could not be loaded.")
                return
            }
            let decoder = JSONDecoder()
            decoder.keyDecodingStrategy = .convertFromSnakeCase
            let payload = try decoder.decode(Payload.self, from: data)
            apply(payload)
            state = .loaded
        } catch {
            state = .failed("The legal documents could not be loaded. Check your connection.")
        }
    }

    private func apply(_ payload: Payload) {
        var resolved: [LegalLink] = []
        var missing: [String] = []
        func add(_ document: Document?, id: String, title: String, detail: String) {
            guard let document, document.published, let raw = document.url, let url = URL(string: raw) else {
                missing.append(title)
                return
            }
            resolved.append(LegalLink(id: id, title: title, detail: detail, url: url))
        }
        add(payload.terms, id: "terms", title: "Terms of service",
            detail: "The agreement that covers your use of SWOLO.")
        add(payload.privacy, id: "privacy", title: "Privacy policy",
            detail: "What SWOLO collects, why, how long it keeps it and your rights.")
        add(payload.communityGuidelines, id: "guidelines", title: "Community guidelines",
            detail: "The behaviour expected in every club, crew, event and message.")
        add(payload.accountDeletion, id: "deletion", title: "Delete your account outside the app",
            detail: "The public account-deletion resource required by the app stores.")
        if let support = payload.support, support.published == true,
           let raw = support.url, let url = URL(string: raw) {
            resolved.append(LegalLink(
                id: "support",
                title: "Support",
                detail: "Contact the team about an account, safety or billing question.",
                url: url
            ))
        } else {
            missing.append("Support page")
        }
        if let email = payload.support?.email, !email.isEmpty, !email.hasSuffix(".invalid") {
            supportEmail = email
        } else {
            supportEmail = nil
        }
        links = resolved
        unpublished = missing
    }

    private struct Document: Decodable {
        let version: String?
        let url: String?
        let path: String?
        let published: Bool
    }

    private struct Support: Decodable {
        let email: String?
        let url: String?
        let published: Bool?
    }

    private struct Payload: Decodable {
        let terms: Document?
        let privacy: Document?
        let communityGuidelines: Document?
        let support: Support?
        let accountDeletion: Document?
    }
}
