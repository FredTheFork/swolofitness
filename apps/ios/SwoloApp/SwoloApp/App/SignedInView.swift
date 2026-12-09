import FeatureCheckIns
import FeatureCommunities
import FeatureDiscover
import FeatureEvents
import FeatureFeed
import FeatureMessages
import FeatureMoments
import FeatureTrainers
import FeatureVenues
import SwoloSession
import SwiftUI

@MainActor
final class AppGateModel: ObservableObject {
    @Published var loading = true
    @Published var errorMessage: String?
    @Published var onboardingComplete = false
    @Published var emailVerified = false

    private let account: AccountAPIClient

    init(account: AccountAPIClient) {
        self.account = account
    }

    func load() async {
        loading = true
        errorMessage = nil
        do {
            let me = try await account.me()
            onboardingComplete = me.onboardingComplete
            emailVerified = me.emailVerified
        } catch {
            errorMessage = error.localizedDescription
        }
        loading = false
    }
}

@MainActor
struct EmailVerificationView: View {
    let account: AccountAPIClient
    let onCheck: () -> Void
    let onSignOut: () -> Void
    @State private var email = ""
    @State private var busy = false
    @State private var notice: String?

    var body: some View {
        VStack(spacing: 12) {
            Text("Verify your email").font(.largeTitle.bold())
            Text(
                "We sent a verification link to your address. Open it on this phone, then check again. Posting, messaging and profile setup unlock after verification."
            )
            .multilineTextAlignment(.center)
            .foregroundStyle(.secondary)
            TextField("Email address", text: $email)
                .textFieldStyle(.roundedBorder)
                .textInputAutocapitalization(.never)
                .keyboardType(.emailAddress)
            Button(busy ? "Sending…" : "Resend verification email") {
                Task {
                    busy = true
                    do {
                        try await account.resendVerification(email: email.trimmingCharacters(in: .whitespacesAndNewlines))
                        notice = "If the address needs verification, a new link is on its way."
                    } catch {
                        notice = error.localizedDescription
                    }
                    busy = false
                }
            }
            .buttonStyle(.borderedProminent)
            .disabled(busy || email.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            Button("I've verified — check again", action: onCheck)
                .disabled(busy)
            Button("Sign out", action: onSignOut)
                .disabled(busy)
            if let notice {
                Text(notice).font(.footnote).multilineTextAlignment(.center)
            }
        }
        .padding(24)
        .frame(maxWidth: 560)
    }
}

@MainActor
struct SignedInView: View {
    @ObservedObject var session: SessionModel
    let userID: UUID
    let configuration: AppConfiguration
    @StateObject private var gate: AppGateModel
    @State private var tab = 0

    init(session: SessionModel, userID: UUID, configuration: AppConfiguration) {
        self.session = session
        self.userID = userID
        self.configuration = configuration
        _gate = StateObject(wrappedValue: AppGateModel(account: session.account))
    }

    private var clientVersion: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
            ?? "0.1.0"
    }

    var body: some View {
        Group {
            if gate.loading {
                ProgressView()
            } else if let error = gate.errorMessage {
                VStack(spacing: 12) {
                    Text(error).multilineTextAlignment(.center)
                    Button("Try again") {
                        Task { await gate.load() }
                    }
                }
                .padding()
            } else if !gate.emailVerified {
                EmailVerificationView(
                    account: session.account,
                    onCheck: { Task { await gate.load() } },
                    onSignOut: { Task { await session.signOut() } }
                )
            } else if !gate.onboardingComplete {
                OnboardingView(account: session.account) {
                    Task { await gate.load() }
                }
            } else {
                TabView(selection: $tab) {
                    ProfileView(account: session.account)
                        .tabItem { Label("Profile", systemImage: "person.crop.circle") }
                        .tag(0)
                    VenuesView(
                        baseURL: configuration.apiBaseURL,
                        session: session.manager,
                        clientVersion: clientVersion
                    )
                    .tabItem { Label("Venues", systemImage: "mappin.and.ellipse") }
                    .tag(1)
                    DiscoverView(
                        baseURL: configuration.apiBaseURL,
                        session: session.manager,
                        clientVersion: clientVersion
                    )
                    .tabItem { Label("Discover", systemImage: "person.2") }
                    .tag(2)
                    CommunitiesView(
                        baseURL: configuration.apiBaseURL,
                        session: session.manager,
                        clientVersion: clientVersion
                    )
                    .tabItem { Label("Communities", systemImage: "person.3") }
                    .tag(3)
                    EventsView(
                        baseURL: configuration.apiBaseURL,
                        session: session.manager,
                        clientVersion: clientVersion
                    )
                    .tabItem { Label("Events", systemImage: "calendar") }
                    .tag(4)
                    TrainersView(
                        baseURL: configuration.apiBaseURL,
                        session: session.manager,
                        clientVersion: clientVersion
                    )
                    .tabItem { Label("Trainers", systemImage: "figure.strengthtraining.traditional") }
                    .tag(5)
                    FeedView(
                        baseURL: configuration.apiBaseURL,
                        session: session.manager,
                        clientVersion: clientVersion,
                        viewerId: userID
                    )
                    .tabItem { Label("Feed", systemImage: "square.grid.2x2") }
                    .tag(6)
                    MessagesView(
                        baseURL: configuration.apiBaseURL,
                        realtimeURL: configuration.realtimeURL,
                        session: session.manager,
                        clientVersion: clientVersion
                    )
                    .tabItem { Label("Messages", systemImage: "bubble.left.and.bubble.right") }
                    .tag(7)
                    CheckInView(
                        baseURL: configuration.apiBaseURL,
                        session: session.manager,
                        clientVersion: clientVersion
                    )
                    .tabItem { Label("Check-ins", systemImage: "mappin.circle") }
                    .tag(8)
                    MomentsView(
                        baseURL: configuration.apiBaseURL,
                        session: session.manager,
                        clientVersion: clientVersion
                    )
                    .tabItem { Label("Moments", systemImage: "camera") }
                    .tag(9)
                    NotificationInboxView(
                        session: session,
                        onOpenLink: openNotificationLink
                    )
                    .tabItem { Label("Alerts", systemImage: "bell") }
                    .tag(10)
                    SettingsView(session: session)
                        .tabItem { Label("Account", systemImage: "gearshape") }
                        .tag(11)
                }
            }
        }
        .task(id: userID) {
            await gate.load()
            await AppDelegate.requestAuthorizationAndRegister()
        }
        .onReceive(NotificationCenter.default.publisher(for: .swoloPushToken)) { note in
            guard let token = note.object as? String, !token.isEmpty else { return }
            let device = DeviceInfo(
                installationID: session.device.installationID,
                appVersion: session.device.appVersion,
                locale: session.device.locale,
                timezone: session.device.timezone,
                pushToken: token
            )
            Task { try? await session.account.registerDevice(device) }
        }
        .onReceive(NotificationCenter.default.publisher(for: .swoloOpenLink)) { note in
            guard let link = note.object as? String else { return }
            openNotificationLink(link)
        }
        .accessibilityIdentifier("app.root")
    }

    private func openNotificationLink(_ link: String) {
        guard let url = URL(string: link) else { return }
        switch url.host?.lowercased() {
        case "conversation", "message", "messages": tab = 7
        case "club", "crew", "community": tab = 3
        case "event", "rsvp": tab = 4
        case "trainer", "booking", "professional": tab = 5
        case "venue": tab = 1
        case "post", "moment", "hashtag": tab = 6
        case "safety", "appeal", "privacy": tab = 11
        case "notifications": tab = 10
        default: tab = 2
        }
    }
}
