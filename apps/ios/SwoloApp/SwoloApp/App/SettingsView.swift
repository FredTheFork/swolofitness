import SwiftUI
import SwoloSession
import SwoloUI

@MainActor
final class SettingsModel: ObservableObject {
    @Published var loading = true
    @Published var busy = false
    @Published var errorMessage: String?
    @Published var notice: String?
    @Published var emailVerified = true
    @Published var notificationPreferencesLoaded = false
    @Published var notificationPreferencesError: String?
    @Published var sessions: [AccountSessionDTO] = []
    @Published var consents: [ConsentDTO] = []
    @Published var notifications = NotificationPreferencesDTO(
        categories: [],
        quietHours: QuietHoursDTO(
            enabled: false,
            startLocalTime: "22:00",
            endLocalTime: "07:00",
            timezone: TimeZone.current.identifier
        )
    )
    @Published var exportStatus: ExportStatusDTO?
    @Published var username = ""
    @Published var invite: InviteDTO?

    private let account: AccountAPIClient
    private let categories = [
        "social", "communities", "events", "messages", "trainers", "marketing", "safety", "matching"
    ]

    init(account: AccountAPIClient) {
        self.account = account
    }

    func load() async {
        loading = true
        errorMessage = nil
        do {
            let me = try await account.me()
            let sessions = try await account.sessions()
            let consents = try await account.consents()
            let preferences: NotificationPreferencesDTO
            do {
                preferences = try await account.notificationPreferences()
                notificationPreferencesLoaded = true
                notificationPreferencesError = nil
            } catch {
                preferences = NotificationPreferencesDTO(
                    categories: [],
                    quietHours: notifications.quietHours
                )
                notificationPreferencesLoaded = false
                notificationPreferencesError =
                    "Could not load saved notification preferences. Saving is disabled until they load."
            }
            emailVerified = me.emailVerified
            username = me.profile.username
            self.sessions = sessions.data
            self.consents = consents.data
            let configured = Dictionary(
                uniqueKeysWithValues: preferences.categories.map { ($0.category, $0) }
            )
            notifications = NotificationPreferencesDTO(
                categories: categories.map { category in
                    configured[category]
                        ?? CategoryPreferenceDTO(
                            category: category,
                            push: true,
                            email: false,
                            inApp: true
                        )
                },
                quietHours: preferences.quietHours
            )
        } catch {
            errorMessage = error.localizedDescription
        }
        loading = false
    }

    func revoke(_ session: AccountSessionDTO) async {
        busy = true
        errorMessage = nil
        do {
            try await account.revokeSession(session.id)
            sessions.removeAll { $0.id == session.id }
            notice = "Session revoked."
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    func setConsent(_ type: String, granted: Bool) async {
        let version = consents.first(where: { $0.consentType == type })?.version ?? "2026-01"
        busy = true
        errorMessage = nil
        do {
            try await account.setConsent(
                ConsentPatch(consentType: type, version: version, granted: granted)
            )
            consents = try await account.consents().data
            notice = granted ? "Consent recorded." : "Consent withdrawn."
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    func saveNotifications() async {
        guard notificationPreferencesLoaded else {
            errorMessage =
                "Reload notification preferences before saving, so saved choices are not overwritten."
            return
        }
        guard !notifications.quietHours.enabled
            || notifications.quietHours.startLocalTime != notifications.quietHours.endLocalTime
        else {
            errorMessage = "Quiet hours must start and end at different times."
            return
        }
        busy = true
        errorMessage = nil
        do {
            var preferences = notifications
            preferences.quietHours.timezone = TimeZone.current.identifier
            try await account.saveNotificationPreferences(preferences)
            notice = "Notification preferences saved."
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    func requestExport() async {
        busy = true
        errorMessage = nil
        do {
            let created = try await account.requestExport()
            exportStatus = try await account.exportStatus(created.exportId)
            notice = exportStatus?.state == "ready"
                ? "Your export is ready."
                : "Your export is being prepared. Reload in a moment."
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    func deactivate() async -> Bool {
        busy = true
        errorMessage = nil
        do {
            try await account.deactivate()
            busy = false
            return true
        } catch {
            errorMessage = error.localizedDescription
            busy = false
            return false
        }
    }

    func deleteAccount(password: String, immediate: Bool) async -> Bool {
        // A social-only account has no password. An empty field sends the
        // signed-in username instead; the server compares it and otherwise
        // refuses the deletion.
        let trimmed = password.trimmingCharacters(in: .whitespacesAndNewlines)
        let confirmation = trimmed.isEmpty ? username : nil
        guard !username.isEmpty else {
            errorMessage = "Reload Settings before deleting this account."
            return false
        }
        busy = true
        errorMessage = nil
        do {
            let result = try await account.deleteAccount(
                password: trimmed.isEmpty ? nil : trimmed,
                confirmUsername: confirmation,
                immediate: immediate
            )
            notice = immediate
                ? "Your account is being deleted."
                : "Deletion scheduled for \(result.scheduledFor.prefix(10))."
            busy = false
            return true
        } catch {
            errorMessage = error.localizedDescription
            busy = false
            return false
        }
    }

    func restorePurchases() async {
        busy = true
        errorMessage = nil
        do {
            if #available(iOS 15.0, *) {
                try await StoreKitBilling.restore()
                notice = "The App Store was resynchronised. Purchases already verified by SWOLO stay active; contact support if one is missing."
            } else {
                errorMessage = "This device does not support App Store restore."
            }
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    func createInvite() async {
        busy = true
        errorMessage = nil
        do {
            invite = try await account.createInvite(maxUses: 5, expiresInDays: 30)
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }
}

@MainActor
private struct InviteSheet: View {
    @ObservedObject var model: SettingsModel
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    SwoloHeader("Invite a friend", eyebrow: "Community")
                    SwoloCard {
                        if let invite = model.invite {
                            Text(invite.code)
                                .font(.system(size: 30, weight: .bold, design: .monospaced))
                                .foregroundStyle(SwoloPalette.textPrimary)
                                .textSelection(.enabled)
                            Text("\(invite.remainingUses) of \(invite.maxUses) uses left · expires \(invite.expiresAt.prefix(10))")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                            if let url = URL(string: invite.shareUrl) {
                                ShareLink(item: url) {
                                    Text("Share invite link")
                                        .swoloFont(15, weight: .semibold)
                                        .foregroundStyle(SwoloPalette.textInverse)
                                        .frame(maxWidth: .infinity)
                                        .frame(height: SwoloMetrics.controlHeight)
                                        .background(SwoloPalette.paper)
                                        .clipShape(
                                            RoundedRectangle(
                                                cornerRadius: SwoloRadius.control,
                                                style: .continuous
                                            )
                                        )
                                }
                                .buttonStyle(.plain)
                            }
                        } else if model.busy {
                            SwoloLoading()
                        } else {
                            Text("Create a code that a new member can use when they join SWOLO.")
                                .font(SwoloType.body)
                                .foregroundStyle(SwoloPalette.textSecondary)
                            SwoloPrimaryButton("Create invite code", busy: model.busy) {
                                Task { await model.createInvite() }
                            }
                        }
                    }
                    if let error = model.errorMessage {
                        SwoloNotice(error, isError: true)
                    }
                }
                .padding(SwoloMetrics.screenPadding)
            }
            .swoloCanvas()
            .navigationTitle("Invite")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
            }
            .task {
                if model.invite == nil { await model.createInvite() }
            }
        }
    }
}

@MainActor
struct SettingsView: View {
    @ObservedObject var session: SessionModel
    @StateObject private var model: SettingsModel
    @State private var showDeactivate = false
    @State private var showDelete = false
    @State private var showSafety = false
    @State private var showLegal = false
    @State private var showInvite = false
    @State private var deletePassword = ""
    @State private var deleteImmediately = false

    init(session: SessionModel) {
        self.session = session
        _model = StateObject(wrappedValue: SettingsModel(account: session.account))
    }

    var body: some View {
        Group {
            if model.loading {
                ZStack {
                    SwoloPalette.ink.ignoresSafeArea()
                    SwoloLoading()
                }
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        SwoloHeader("Account", eyebrow: "Settings")
                        if !model.emailVerified {
                            SwoloNotice(
                                "Your email is not verified yet. Use the link we sent to unlock posting and messaging.",
                                isError: true
                            )
                        }
                        sessionsCard
                        dataCard
                        notificationsCard
                        consentsCard
                        actionsCard
                        dangerCard
                        messages
                    }
                    .padding(.horizontal, SwoloMetrics.screenPadding)
                    .padding(.top, 10)
                    .frame(maxWidth: 560)
                    .frame(maxWidth: .infinity)
                }
                .swoloCanvas()
            }
        }
        .task { await model.load() }
        .sheet(isPresented: $showLegal) {
            LegalView()
        }
        .sheet(isPresented: $showInvite) {
            InviteSheet(model: model)
        }
        .sheet(isPresented: $showSafety) {
            SafetyCentreView(session: session)
        }
        .alert("Deactivate account?", isPresented: $showDeactivate) {
            Button("Cancel", role: .cancel) {}
            Button("Deactivate", role: .destructive) {
                Task {
                    if await model.deactivate() {
                        await session.signOut()
                    }
                }
            }
        } message: {
            Text(
                "Your profile is hidden and every session is signed out. Sign in again to reactivate it."
            )
        }
        .alert("Delete account permanently?", isPresented: $showDelete) {
            SecureField("Password (blank if you sign in with Apple)", text: $deletePassword)
            Button("Keep my account", role: .cancel) {}
            Button("Delete", role: .destructive) {
                Task {
                    if await model.deleteAccount(
                        password: deletePassword,
                        immediate: deleteImmediately
                    ) {
                        await session.signOut()
                    }
                }
            }
        } message: {
            Text(
                (deleteImmediately
                    ? "This removes your profile, posts, media, social records and other data described in the Privacy Policy. This cannot be undone."
                    : "Access ends now and your data is scheduled for permanent deletion in 30 days. Sign in again before then to cancel. After deletion it cannot be undone.")
                    + " An account with no password is confirmed with your username instead."
            )
        }
    }

    private var sessionsCard: some View {
        SwoloCard {
            SwoloSectionHeader("Sessions")
            ForEach(model.sessions) { item in
                VStack(alignment: .leading, spacing: 8) {
                    HStack(alignment: .top, spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(
                                "\(item.platform) · \(item.appVersion)" +
                                    (item.current ? " · this device" : "")
                            )
                            .font(SwoloType.headline)
                            .foregroundStyle(SwoloPalette.textPrimary)
                            Text("Last used \(item.lastUsedAt.prefix(16))")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                        }
                        Spacer(minLength: 8)
                        if !item.current {
                            SwoloChip("Revoke") {
                                Task { await model.revoke(item) }
                            }
                            .disabled(model.busy)
                        }
                    }
                    Rectangle()
                        .fill(SwoloPalette.hairline)
                        .frame(height: 1)
                }
                .padding(.bottom, 2)
            }
        }
    }

    private var dataCard: some View {
        SwoloCard {
            SwoloSectionHeader("Your data")
            Text("Export a copy of the data saved on your account.")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
            SwoloSecondaryButton(
                "Request a data export",
                systemImage: "arrow.down.circle"
            ) {
                Task { await model.requestExport() }
            }
            .disabled(model.busy)
            if let export = model.exportStatus {
                Text("State: \(export.state)")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
                if let urlString = export.downloadUrl,
                   let url = URL(string: urlString) {
                    Link("Download your export", destination: url)
                        .font(SwoloType.callout)
                        .foregroundStyle(SwoloPalette.accent)
                }
            }
        }
    }

    private var notificationsCard: some View {
        SwoloCard {
            SwoloSectionHeader("Notifications")
            Toggle("Quiet hours", isOn: $model.notifications.quietHours.enabled)
                .font(SwoloType.body)
                .foregroundStyle(SwoloPalette.textPrimary)
                .tint(SwoloPalette.accent)
            if model.notifications.quietHours.enabled {
                Text(
                    "\(model.notifications.quietHours.startLocalTime)–" +
                        "\(model.notifications.quietHours.endLocalTime) in your device timezone."
                )
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
            }
            ForEach($model.notifications.categories) { $category in
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 10) {
                        Text(category.category.capitalized)
                            .font(SwoloType.body)
                            .foregroundStyle(SwoloPalette.textPrimary)
                        Spacer(minLength: 8)
                        Toggle("Push", isOn: $category.push)
                            .labelsHidden()
                            .tint(SwoloPalette.accent)
                        Toggle("Email", isOn: $category.email)
                            .labelsHidden()
                            .tint(SwoloPalette.accent)
                        Toggle("In-app", isOn: $category.inApp)
                            .labelsHidden()
                            .tint(SwoloPalette.accent)
                    }
                    Picker("Frequency", selection: $category.frequency) {
                        Text("Instant").tag("instant")
                        Text("Daily digest").tag("daily")
                        Text("Weekly digest").tag("weekly")
                    }
                    .pickerStyle(.segmented)
                }
            }
            Toggle(
                "Show message previews in push notifications",
                isOn: $model.notifications.pushPreview
            )
            .font(SwoloType.body)
            .foregroundStyle(SwoloPalette.textPrimary)
            .tint(SwoloPalette.accent)
            if !model.notificationPreferencesLoaded {
                Text(
                    model.notificationPreferencesError
                        ?? "Notification preferences are not loaded."
                )
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.danger)
            }
            SwoloPrimaryButton("Save notification preferences", busy: model.busy) {
                Task { await model.saveNotifications() }
            }
            .disabled(model.busy || !model.notificationPreferencesLoaded)
        }
    }

    private var consentsCard: some View {
        SwoloCard {
            SwoloSectionHeader("Consents")
            ForEach(
                ["marketing", "analytics", "location", "routine_learning", "health_data"],
                id: \.self
            ) { type in
                Toggle(
                    type.replacingOccurrences(of: "_", with: " ").capitalized,
                    isOn: Binding(
                        get: {
                            model.consents.first(where: {
                                $0.consentType == type
                            })?.granted == true
                        },
                        set: { granted in
                            Task { await model.setConsent(type, granted: granted) }
                        }
                    )
                )
                .font(SwoloType.body)
                .foregroundStyle(SwoloPalette.textPrimary)
                .tint(SwoloPalette.accent)
            }
            Text(
                "Terms and privacy consent cannot be withdrawn while the account exists; delete your account to withdraw them."
            )
            .font(SwoloType.caption)
            .foregroundStyle(SwoloPalette.textTertiary)
        }
    }

    private var actionsCard: some View {
        SwoloCard {
            SwoloSectionHeader("Safety and access")
            SwoloSecondaryButton("Open safety centre", systemImage: "shield") {
                showSafety = true
            }
            SwoloSecondaryButton("Legal and support", systemImage: "doc.text") {
                showLegal = true
            }
            SwoloSecondaryButton("Invite a friend", systemImage: "person.badge.plus") {
                showInvite = true
            }
            SwoloSecondaryButton("Restore purchases", systemImage: "arrow.clockwise") {
                Task { await model.restorePurchases() }
            }
            .disabled(model.busy)
            SwoloSecondaryButton(
                "Sign out on this device",
                systemImage: "rectangle.portrait.and.arrow.right"
            ) {
                Task { await session.signOut() }
            }
        }
    }

    private var dangerCard: some View {
        SwoloCard {
            SwoloSectionHeader("Danger zone")
            SwoloSecondaryButton("Deactivate account") {
                showDeactivate = true
            }
            Picker("Deletion timing", selection: $deleteImmediately) {
                Text("30-day grace").tag(false)
                Text("Delete data now").tag(true)
            }
            .pickerStyle(.segmented)
            .disabled(model.busy)
            Text(
                deleteImmediately
                    ? "Your data is deleted now. This cannot be undone."
                    : "Access ends now. Your data is permanently deleted after 30 days; sign in again before then to cancel."
            )
            .font(SwoloType.caption)
            .foregroundStyle(SwoloPalette.textTertiary)
            Button {
                showDelete = true
            } label: {
                Text("Delete account permanently")
                    .swoloFont(16, weight: .semibold)
                    .foregroundStyle(SwoloPalette.textInverse)
                    .frame(maxWidth: .infinity)
                    .frame(height: SwoloMetrics.controlHeight)
                    .background(SwoloPalette.danger)
                    .clipShape(
                        RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                    )
            }
            .buttonStyle(.plain)
        }
    }

    private var messages: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let error = model.errorMessage {
                SwoloNotice(error, isError: true)
            }
            if let notice = model.notice {
                SwoloNotice(notice)
            }
        }
    }
}

@MainActor
final class NotificationInboxModel: ObservableObject {
    @Published var items: [NotificationItemDTO] = []
    @Published var unread = 0
    @Published var loading = true
    @Published var errorMessage: String?

    private let account: AccountAPIClient

    init(account: AccountAPIClient) {
        self.account = account
    }

    func load() async {
        loading = true
        errorMessage = nil
        do {
            async let page = account.notifications()
            async let count = account.unreadNotificationCount()
            items = try await page.data
            unread = try await count.unread
        } catch {
            errorMessage = error.localizedDescription
        }
        loading = false
    }

    func markRead(_ item: NotificationItemDTO, onOpen: (String) -> Void) {
        if item.readAt == nil {
            Task {
                try? await account.markNotificationRead(item.id)
                items = items.map {
                    $0.id == item.id
                        ? NotificationItemDTO(
                            id: $0.id,
                            type: $0.type,
                            category: $0.category,
                            subjectType: $0.subjectType,
                            subjectId: $0.subjectId,
                            payload: $0.payload,
                            deepLink: $0.deepLink,
                            readAt: ISO8601DateFormatter().string(from: Date()),
                            createdAt: $0.createdAt,
                            deliveries: $0.deliveries
                        )
                        : $0
                }
                unread = max(0, unread - 1)
            }
        }
        onOpen(item.deepLink)
    }

    func markAllRead() async {
        do {
            try await account.markAllNotificationsRead()
            await load()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

struct NotificationInboxView: View {
    @ObservedObject var session: SessionModel
    let onOpenLink: (String) -> Void
    @StateObject private var model: NotificationInboxModel

    init(session: SessionModel, onOpenLink: @escaping (String) -> Void) {
        self.session = session
        self.onOpenLink = onOpenLink
        _model = StateObject(wrappedValue: NotificationInboxModel(account: session.account))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                SwoloHeader("Alerts", eyebrow: "Notifications") {
                    SwoloIconButton("arrow.clockwise", label: "Refresh") {
                        Task { await model.load() }
                    }
                }
                HStack(alignment: .bottom, spacing: 12) {
                    SwoloStat(value: "\(model.unread)", label: "Unread")
                    Spacer(minLength: 8)
                    SwoloChip(
                        "Mark all read",
                        systemImage: "checkmark",
                        selected: model.unread > 0
                    ) {
                        Task { await model.markAllRead() }
                    }
                    .disabled(model.unread == 0)
                }
                if model.loading {
                    SwoloLoading()
                }
                if let error = model.errorMessage {
                    SwoloNotice(error, isError: true)
                }
                if !model.loading && model.items.isEmpty && model.errorMessage == nil {
                    SwoloEmptyState(
                        "No alerts yet",
                        message: "Activity from your clubs, events and connections arrives here.",
                        systemImage: "bell"
                    )
                }
                ForEach(model.items) { item in
                    SwoloCard {
                        HStack(alignment: .top, spacing: 10) {
                            Text(item.type.replacingOccurrences(of: ".", with: " ").capitalized)
                                .font(SwoloType.headline)
                                .foregroundStyle(SwoloPalette.textPrimary)
                            Spacer(minLength: 8)
                            if item.readAt == nil {
                                Text("UNREAD")
                                    .font(SwoloType.meta)
                                    .tracking(1)
                                    .foregroundStyle(SwoloPalette.textInverse)
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 4)
                                    .background(SwoloPalette.paper)
                                    .clipShape(
                                        RoundedRectangle(
                                            cornerRadius: SwoloRadius.chip,
                                            style: .continuous
                                        )
                                    )
                            }
                        }
                        if let preview = item.payload["preview"] {
                            Text(preview)
                                .font(SwoloType.body)
                                .foregroundStyle(SwoloPalette.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        Text(
                            "\(item.category?.capitalized ?? "Social") · " +
                                item.createdAt.prefix(16).replacingOccurrences(of: "T", with: " ")
                        )
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textTertiary)
                        HStack(spacing: 8) {
                            SwoloChip("Open", systemImage: "arrow.up.right") {
                                model.markRead(item, onOpen: onOpenLink)
                            }
                            Spacer(minLength: 0)
                            Text(item.deepLink)
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textTertiary)
                                .lineLimit(1)
                        }
                    }
                }
            }
            .padding(.horizontal, SwoloMetrics.screenPadding)
            .padding(.top, 10)
        }
        .swoloCanvas()
        .task { await model.load() }
    }
}

@MainActor
final class SafetyCentreModel: ObservableObject {
    @Published var blocked: [BlockedMemberDTO] = []
    @Published var contacts: [TrustedContactDTO] = []
    @Published var appeals: [AppealDTO] = []
    @Published var privacyRequests: [PrivacyRequestDTO] = []
    @Published var errorMessage: String?
    @Published var notice: String?
    @Published var busy = false

    @Published var targetType = "user"
    @Published var targetId = ""
    @Published var reason = "harassment"
    @Published var detail = ""

    @Published var contactName = ""
    @Published var contactRelationship = ""
    @Published var contactEmail = ""
    @Published var contactPhone = ""
    @Published var eventId = ""
    @Published var selectedContactId: UUID?

    @Published var appealDecisionId = ""
    @Published var appealBody = ""
    @Published var privacyKind = "access"
    @Published var privacyBody = ""

    let targetTypes = [
        "user", "profile", "post", "comment", "message", "moment",
        "club", "crew", "event", "venue", "professional", "booking_review"
    ]
    let reasons = [
        "harassment", "spam", "hate_speech", "threats", "bullying", "scam",
        "impersonation", "sexual_content", "non_consensual_imagery",
        "dangerous_meetup", "illegal_content", "intellectual_property", "other"
    ]
    let privacyKinds = [
        "access", "correction", "erasure", "portability", "objection",
        "restriction", "complaint", "other"
    ]

    private let account: AccountAPIClient

    init(account: AccountAPIClient) {
        self.account = account
    }

    func load() async {
        busy = true
        errorMessage = nil
        do {
            async let blockedPage = account.blockedMembers()
            async let contactPage = account.trustedContacts()
            async let appealPage = account.appeals()
            async let privacyPage = account.privacyRequests()
            blocked = try await blockedPage.data
            contacts = try await contactPage.data
            appeals = try await appealPage.data
            privacyRequests = try await privacyPage.data
            if selectedContactId == nil { selectedContactId = contacts.first?.id }
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    func unblock(_ member: BlockedMemberDTO) async {
        busy = true
        do {
            try await account.unblock(member.profile.userId)
            blocked = try await account.blockedMembers().data
            notice = "Member unblocked."
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    func addContact() async {
        guard !contactName.trimmingCharacters(in: .whitespaces).isEmpty else {
            errorMessage = "Enter a name."
            return
        }
        guard !contactEmail.isEmpty || !contactPhone.isEmpty else {
            errorMessage = "Add an email address or phone number."
            return
        }
        busy = true
        do {
            _ = try await account.addTrustedContact(
                TrustedContactPatch(
                    name: contactName,
                    relationship: contactRelationship.isEmpty ? nil : contactRelationship,
                    email: contactEmail.isEmpty ? nil : contactEmail,
                    phone: contactPhone.isEmpty ? nil : contactPhone
                )
            )
            contactName = ""
            contactRelationship = ""
            contactEmail = ""
            contactPhone = ""
            contacts = try await account.trustedContacts().data
            selectedContactId = contacts.first?.id
            notice = "Trusted contact saved."
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    func deleteContact(_ contact: TrustedContactDTO) async {
        busy = true
        do {
            try await account.deleteTrustedContact(contact.id)
            contacts = try await account.trustedContacts().data
            if selectedContactId == contact.id { selectedContactId = contacts.first?.id }
            notice = "Trusted contact removed."
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    func shareEvent() async {
        guard let event = UUID(uuidString: eventId.trimmingCharacters(in: .whitespaces)),
              let contact = selectedContactId else {
            errorMessage = "Enter a valid event ID and choose a trusted contact."
            return
        }
        busy = true
        do {
            try await account.shareEventSafety(eventId: event, contactId: contact)
            notice = "That contact can see the event safety details; your live location is not shared."
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    func revokeShare() async {
        guard let event = UUID(uuidString: eventId.trimmingCharacters(in: .whitespaces)) else {
            errorMessage = "Enter a valid event ID."
            return
        }
        busy = true
        do {
            try await account.revokeEventSafety(eventId: event)
            notice = "Event safety sharing revoked."
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    func submitAppeal() async {
        guard let decision = UUID(uuidString: appealDecisionId.trimmingCharacters(in: .whitespaces)) else {
            errorMessage = "Enter the decision ID from the moderation notice."
            return
        }
        guard appealBody.count >= 10 else {
            errorMessage = "Explain the appeal in at least ten characters."
            return
        }
        busy = true
        do {
            _ = try await account.createAppeal(
                AppealPatch(decisionId: decision.uuidString, body: appealBody)
            )
            appealDecisionId = ""
            appealBody = ""
            appeals = try await account.appeals().data
            notice = "Appeal submitted for independent review."
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    func submitPrivacyRequest() async {
        guard privacyBody.count >= 10 else {
            errorMessage = "Describe the request in at least ten characters."
            return
        }
        busy = true
        do {
            _ = try await account.createPrivacyRequest(
                PrivacyRequestPatch(kind: privacyKind, body: privacyBody)
            )
            privacyBody = ""
            privacyRequests = try await account.privacyRequests().data
            notice = "Privacy request submitted."
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }
}

struct SafetyCentreView: View {
    @ObservedObject var session: SessionModel
    @StateObject private var model: SafetyCentreModel
    @State private var tab = 0
    @Environment(\.dismiss) private var dismiss

    private let sections = ["Blocks", "Report", "Trusted", "Appeals", "Privacy"]

    init(session: SessionModel) {
        self.session = session
        _model = StateObject(wrappedValue: SafetyCentreModel(account: session.account))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                SwoloHeader("Safety", eyebrow: "Safety centre") {
                    HStack(spacing: 8) {
                        SwoloIconButton("arrow.clockwise", label: "Reload") {
                            Task { await model.load() }
                        }
                        .disabled(model.busy)
                        .opacity(model.busy ? 0.5 : 1)
                        SwoloIconButton("xmark", label: "Close") {
                            dismiss()
                        }
                    }
                }
                sectionPicker
                if model.busy {
                    SwoloLoading()
                }
                if let error = model.errorMessage {
                    SwoloNotice(error, isError: true)
                }
                if let notice = model.notice {
                    SwoloNotice(notice)
                }
                switch tab {
                case 0: blocks
                case 1: report
                case 2: trusted
                case 3: appeals
                default: privacy
                }
            }
            .padding(.horizontal, SwoloMetrics.screenPadding)
            .padding(.top, 10)
            .padding(.bottom, 48)
        }
        .swoloCanvas()
        .task { await model.load() }
    }

    /// Section indices are unchanged: Blocks 0, Report 1, Trusted 2, Appeals 3,
    /// Privacy 4.
    private var sectionPicker: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(sections.indices, id: \.self) { index in
                    SwoloChip(sections[index], selected: tab == index) {
                        tab = index
                    }
                }
            }
            .padding(.vertical, 2)
        }
    }

    private func guidanceNote(_ text: String) -> some View {
        Text(text)
            .font(SwoloType.body)
            .foregroundStyle(SwoloPalette.textSecondary)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(14)
            .background(
                RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                    .fill(SwoloPalette.inkRaised)
            )
            .overlay(
                RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                    .stroke(SwoloPalette.hairline, lineWidth: 1)
            )
    }

    private func multilineField(
        _ label: String,
        text: Binding<String>,
        lines: ClosedRange<Int> = 3...6
    ) -> some View {
        TextField(label, text: text, axis: .vertical)
            .lineLimit(lines)
            .font(SwoloType.body)
            .foregroundStyle(SwoloPalette.textPrimary)
            .padding(16)
            .background(
                RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                    .fill(SwoloPalette.inkRaised)
            )
            .overlay(
                RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                    .stroke(SwoloPalette.hairline, lineWidth: 1)
            )
    }

    private func pickerRow(
        _ label: String,
        selection: Binding<String>,
        options: [String],
        display: @escaping (String) -> String = { $0.capitalized }
    ) -> some View {
        HStack {
            Text(label)
                .font(SwoloType.body)
                .foregroundStyle(SwoloPalette.textSecondary)
            Spacer(minLength: 8)
            Picker(label, selection: selection) {
                ForEach(options, id: \.self) { option in
                    Text(display(option)).tag(option)
                }
            }
            .pickerStyle(.menu)
            .labelsHidden()
            .tint(SwoloPalette.textPrimary)
        }
    }

    // MARK: - Blocks

    private var blocks: some View {
        SwoloCard {
            SwoloSectionHeader("Blocked people")
            guidanceNote(
                "Blocked people cannot contact you, see restricted profile information, " +
                    "appear in matching or interact in shared social features."
            )
            if model.blocked.isEmpty {
                SwoloEmptyState(
                    "You have not blocked anyone.",
                    message: "Blocking is always reversible from this screen.",
                    systemImage: "hand.raised"
                )
            }
            ForEach(model.blocked) { member in
                HStack(alignment: .top, spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(member.profile.displayName)
                            .font(SwoloType.headline)
                            .foregroundStyle(SwoloPalette.textPrimary)
                        Text("@\(member.profile.username)")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                    }
                    Spacer(minLength: 8)
                    SwoloChip("Unblock") {
                        Task { await model.unblock(member) }
                    }
                    .disabled(model.busy)
                }
            }
        }
    }

    // MARK: - Report

    private var report: some View {
        SwoloCard {
            SwoloSectionHeader("Report")
            guidanceNote(
                "Every profile, post, comment, message, moment, club, crew and event " +
                    "has its own Report action. Use that action so the exact item is " +
                    "attached to your report; you never type an ID."
            )
            Text(
                "Your report goes to the safety team and is reviewed against the " +
                    "community guidelines. You can add a note in the report sheet."
            )
            .font(SwoloType.caption)
            .foregroundStyle(SwoloPalette.textTertiary)
            .fixedSize(horizontal: false, vertical: true)
        }
    }

    // MARK: - Trusted contacts

    private var trusted: some View {
        VStack(alignment: .leading, spacing: 16) {
            SwoloCard {
                SwoloSectionHeader("Trusted contacts")
                guidanceNote(
                    "A trusted contact receives only the event details you explicitly " +
                        "share. Your live location is never shared."
                )
                ForEach(model.contacts) { contact in
                    VStack(alignment: .leading, spacing: 6) {
                        Text(contact.name)
                            .font(SwoloType.headline)
                            .foregroundStyle(SwoloPalette.textPrimary)
                        if let relationship = contact.relationship {
                            Text(relationship)
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                        }
                        if let email = contact.email {
                            Text(email)
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                        }
                        if let phone = contact.phone {
                            Text(phone)
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                        }
                        Text(contact.consentConfirmed ? "Consent confirmed" : "Consent not confirmed")
                            .font(SwoloType.caption)
                            .foregroundStyle(
                                contact.consentConfirmed ? SwoloPalette.accent : SwoloPalette.warning
                            )
                        HStack(spacing: 8) {
                            SwoloChip(
                                model.selectedContactId == contact.id ? "Selected" : "Select",
                                selected: model.selectedContactId == contact.id
                            ) {
                                model.selectedContactId = contact.id
                            }
                            Button {
                                Task { await model.deleteContact(contact) }
                            } label: {
                                Text("Remove")
                                    .font(SwoloType.callout)
                                    .foregroundStyle(SwoloPalette.danger)
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 8)
                                    .overlay(
                                        RoundedRectangle(
                                            cornerRadius: SwoloRadius.chip,
                                            style: .continuous
                                        )
                                        .stroke(SwoloPalette.hairlineStrong, lineWidth: 1)
                                    )
                            }
                            .buttonStyle(.plain)
                            .disabled(model.busy)
                        }
                    }
                }
                TextField("Name", text: $model.contactName)
                    .textFieldStyle(SwoloFieldStyle())
                TextField("Relationship (optional)", text: $model.contactRelationship)
                    .textFieldStyle(SwoloFieldStyle())
                TextField("Email", text: $model.contactEmail)
                    .textFieldStyle(SwoloFieldStyle())
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                TextField("Phone (optional)", text: $model.contactPhone)
                    .textFieldStyle(SwoloFieldStyle())
                    .keyboardType(.phonePad)
                SwoloPrimaryButton("Save trusted contact") {
                    Task { await model.addContact() }
                }
                .disabled(model.busy)
            }
            SwoloCard {
                SwoloSectionHeader("Event safety sharing")
                TextField("Event ID (UUID)", text: $model.eventId)
                    .textFieldStyle(SwoloFieldStyle())
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                SwoloPrimaryButton("Share event with selected contact") {
                    Task { await model.shareEvent() }
                }
                .disabled(model.busy)
                SwoloSecondaryButton("Revoke event sharing") {
                    Task { await model.revokeShare() }
                }
                .disabled(model.busy)
            }
        }
    }

    // MARK: - Appeals

    private var appeals: some View {
        SwoloCard {
            SwoloSectionHeader("Appeals")
            guidanceNote("An independent reviewer examines the evidence for each appeal.")
            ForEach(model.appeals) { appeal in
                VStack(alignment: .leading, spacing: 4) {
                    Text("Appeal \(appeal.id.uuidString.prefix(8)) · \(appeal.state)")
                        .font(SwoloType.headline)
                        .foregroundStyle(SwoloPalette.textPrimary)
                    Text(appeal.body)
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                    if let note = appeal.resolutionNote {
                        Text(note)
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textTertiary)
                    }
                }
            }
            TextField("Decision ID", text: $model.appealDecisionId)
                .textFieldStyle(SwoloFieldStyle())
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            multilineField(
                "Why should this be reviewed?",
                text: $model.appealBody,
                lines: 3...8
            )
            SwoloPrimaryButton("Submit appeal") {
                Task { await model.submitAppeal() }
            }
            .disabled(model.busy)
        }
    }

    // MARK: - Privacy

    private var privacy: some View {
        SwoloCard {
            SwoloSectionHeader("Privacy requests")
            ForEach(model.privacyRequests) { request in
                VStack(alignment: .leading, spacing: 4) {
                    Text("\(request.kind.capitalized) · \(request.state)")
                        .font(SwoloType.headline)
                        .foregroundStyle(SwoloPalette.textPrimary)
                    Text(request.body)
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(String(request.createdAt.prefix(10)))
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textTertiary)
                }
            }
            pickerRow(
                "Request type",
                selection: $model.privacyKind,
                options: model.privacyKinds
            )
            multilineField(
                "Describe your request",
                text: $model.privacyBody,
                lines: 3...8
            )
            SwoloPrimaryButton("Submit privacy request") {
                Task { await model.submitPrivacyRequest() }
            }
            .disabled(model.busy)
        }
    }
}
