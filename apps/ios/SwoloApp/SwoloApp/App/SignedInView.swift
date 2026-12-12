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
import SwoloUI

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

/// Launch state shown while the stored session is checked.
@MainActor
struct SwoloLaunchView: View {
    var body: some View {
        ZStack {
            SwoloCanvasBackground()
            VStack(spacing: 16) {
                Text("SWOLO")
                    .swoloDisplay(34)
                    .tracking(4)
                    .foregroundStyle(SwoloPalette.textPrimary)
                    .accessibilityIdentifier("app.title")
                ProgressView().tint(SwoloPalette.accent)
            }
        }
        .accessibilityIdentifier("app.root")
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
        SwoloScreen("Verify your email", eyebrow: "One step left") {
            SwoloCard {
                Text("We sent a verification link to your address.")
                    .font(SwoloType.headline)
                    .foregroundStyle(SwoloPalette.textPrimary)
                Text(
                    "Open the link on this phone, then check again. Posting, messaging and profile setup unlock after verification."
                )
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
            }
            TextField("Email address", text: $email)
                .textFieldStyle(SwoloFieldStyle())
                .textInputAutocapitalization(.never)
                .keyboardType(.emailAddress)
            SwoloPrimaryButton(
                busy ? "Sending…" : "Resend verification email",
                busy: busy
            ) {
                Task {
                    busy = true
                    do {
                        try await account.resendVerification(
                            email: email.trimmingCharacters(in: .whitespacesAndNewlines)
                        )
                        notice = "If the address needs verification, a new link is on its way."
                    } catch {
                        notice = error.localizedDescription
                    }
                    busy = false
                }
            }
            .disabled(busy || email.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            SwoloSecondaryButton("I've verified — check again", action: onCheck)
                .disabled(busy)
            Button("Sign out", action: onSignOut)
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
                .disabled(busy)
                .padding(.top, 4)
            if let notice {
                SwoloNotice(notice)
            }
        }
    }
}

private struct MemberPresentation: Identifiable {
    let id = UUID()
    let username: String
}

@MainActor
struct SignedInView: View {
    @ObservedObject var session: SessionModel
    let userID: UUID
    let configuration: AppConfiguration
    @StateObject private var gate: AppGateModel
    @State private var tab = 0
    @State private var memberPresentation: MemberPresentation?
    @State private var reportTarget: ReportTarget?
    @State private var showAlerts = false
    @State private var showAccount = false
    @State private var showCheckIns = false
    @State private var showSafety = false

    /// The five primary destinations. Everything else is reachable inside one
    /// of them: venues, people, clubs, events and coaching under Explore;
    /// check-ins, alerts, safety and account under Profile.
    private let tabs: [(title: String, systemImage: String)] = [
        ("Feed", "house.fill"),
        ("Explore", "magnifyingglass"),
        ("Moments", "plus"),
        ("Messages", "bubble.left.and.bubble.right.fill"),
        ("Profile", "person.fill")
    ]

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
                SwoloLaunchView()
            } else if let error = gate.errorMessage {
                SwoloScreen("Something went wrong", eyebrow: "Session") {
                    SwoloCard {
                        Text(error)
                            .font(SwoloType.body)
                            .foregroundStyle(SwoloPalette.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    SwoloPrimaryButton("Try again") {
                        Task { await gate.load() }
                    }
                }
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
                    FeedView(
                        baseURL: configuration.apiBaseURL,
                        session: session.manager,
                        clientVersion: clientVersion,
                        viewerId: userID
                    )
                    .toolbar(.hidden, for: .tabBar)
                    .tabItem { Label("Feed", systemImage: "house") }
                    .tag(0)
                    ExploreView(
                        baseURL: configuration.apiBaseURL,
                        session: session.manager,
                        clientVersion: clientVersion
                    )
                    .toolbar(.hidden, for: .tabBar)
                    .tabItem { Label("Explore", systemImage: "magnifyingglass") }
                    .tag(1)
                    MomentsView(
                        baseURL: configuration.apiBaseURL,
                        session: session.manager,
                        clientVersion: clientVersion
                    )
                    .toolbar(.hidden, for: .tabBar)
                    .tabItem { Label("Moments", systemImage: "plus") }
                    .tag(2)
                    MessagesView(
                        baseURL: configuration.apiBaseURL,
                        realtimeURL: configuration.realtimeURL,
                        session: session.manager,
                        clientVersion: clientVersion
                    )
                    .toolbar(.hidden, for: .tabBar)
                    .tabItem { Label("Messages", systemImage: "bubble.left.and.bubble.right") }
                    .tag(3)
                    ProfileView(
                        account: session.account,
                        onOpenAccount: { showAccount = true },
                        onOpenCheckIns: { showCheckIns = true },
                        onOpenAlerts: { showAlerts = true },
                        onOpenSafety: { showSafety = true }
                    )
                    .toolbar(.hidden, for: .tabBar)
                    .tabItem { Label("Profile", systemImage: "person.crop.circle") }
                    .tag(4)
                }
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    SwoloTabBar(items: tabs, selection: $tab)
                }
                .background(SwoloPalette.ink)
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
        .onReceive(NotificationCenter.default.publisher(for: .swoloOpenMember)) { note in
            guard let link = note.object as? SwoloMemberLink else { return }
            memberPresentation = MemberPresentation(username: link.username)
        }
        .onReceive(NotificationCenter.default.publisher(for: .swoloReport)) { note in
            guard let link = note.object as? SwoloReportLink else { return }
            reportTarget = ReportTarget(
                targetType: link.targetType,
                targetId: link.targetId,
                label: link.label
            )
        }
        .sheet(item: $memberPresentation) { item in
            MemberProfileSheet(username: item.username, session: session)
        }
        .sheet(item: $reportTarget) { target in
            ReportSheet(target: target, account: session.account)
        }
        .sheet(isPresented: $showAlerts) {
            NotificationInboxView(session: session, onOpenLink: openNotificationLink)
                .preferredColorScheme(.dark)
        }
        .sheet(isPresented: $showAccount) {
            SettingsView(session: session)
                .preferredColorScheme(.dark)
        }
        .sheet(isPresented: $showCheckIns) {
            CheckInView(
                baseURL: configuration.apiBaseURL,
                session: session.manager,
                clientVersion: clientVersion
            )
            .preferredColorScheme(.dark)
        }
        .sheet(isPresented: $showSafety) {
            SafetyCentreView(session: session)
                .preferredColorScheme(.dark)
        }
        .accessibilityIdentifier("app.root")
    }

    private func openNotificationLink(_ link: String) {
        guard let url = URL(string: link) else { return }
        switch url.host?.lowercased() {
        case "member":
            // Profile routes carry a username. An id-only link cannot resolve
            // until the API exposes a by-id lookup, so it opens Discover.
            if let value = url.pathComponents.last, UUID(uuidString: value) == nil {
                memberPresentation = MemberPresentation(username: value)
            } else {
                tab = 1
            }
        case "conversation", "message", "messages": tab = 3
        case "club", "crew", "community", "event", "rsvp",
             "trainer", "booking", "professional", "venue": tab = 1
        case "post", "moment", "hashtag": tab = 0
        case "safety", "appeal", "privacy": showSafety = true
        case "notifications": showAlerts = true
        default: tab = 1
        }
    }
}

private enum ExploreDestination: String, Identifiable {
    case people, places, clubs, events, coaching

    var id: String { rawValue }
}

/// Explore: one destination for members, venues, clubs, activities and coaching.
/// Each section keeps its own screen and filters; the hub supplies access, so the
/// bar keeps five primary destinations.
@MainActor
private struct ExploreView: View {
    let baseURL: URL
    let session: SessionManager
    let clientVersion: String
    @State private var destination: ExploreDestination?

    private let sections: [(title: String, caption: String, systemImage: String, destination: ExploreDestination)] = [
        ("People", "Members, partners, connections", "person.2", .people),
        ("Places", "Venues, maps and check-in", "mappin.and.ellipse", .places),
        ("Clubs & crews", "Communities you train with", "person.3", .clubs),
        ("Activities", "Sessions, events, open invites", "calendar", .events),
        ("Coaching", "Trainers and professionals", "figure.strengthtraining.traditional", .coaching)
    ]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                SwoloHeader("Explore", eyebrow: "Find your next session")
                SwoloCard(padding: 10) {
                    ForEach(Array(sections.enumerated()), id: \.offset) { index, section in
                        if index > 0 {
                            SwoloDivider()
                        }
                        SwoloListRow(
                            section.title,
                            caption: section.caption,
                            systemImage: section.systemImage
                        ) {
                            destination = section.destination
                        }
                    }
                }
            }
            .padding(.horizontal, SwoloMetrics.screenPadding)
            .padding(.top, 8)
            .frame(maxWidth: 560)
            .frame(maxWidth: .infinity)
        }
        .swoloCanvas()
        .sheet(item: $destination) { target in
            sheetContent(target)
                .preferredColorScheme(.dark)
        }
    }

    @ViewBuilder
    private func sheetContent(_ target: ExploreDestination) -> some View {
        switch target {
        case .people:
            DiscoverView(baseURL: baseURL, session: session, clientVersion: clientVersion)
        case .places:
            VenuesView(baseURL: baseURL, session: session, clientVersion: clientVersion)
        case .clubs:
            CommunitiesView(baseURL: baseURL, session: session, clientVersion: clientVersion)
        case .events:
            EventsView(baseURL: baseURL, session: session, clientVersion: clientVersion)
        case .coaching:
            TrainersView(baseURL: baseURL, session: session, clientVersion: clientVersion)
        }
    }
}
