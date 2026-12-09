import SwiftUI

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
        guard !password.isEmpty else {
            errorMessage = "Enter your password to confirm permanent deletion."
            return false
        }
        busy = true
        errorMessage = nil
        do {
            let result = try await account.deleteAccount(password: password, immediate: immediate)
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
}

@MainActor
struct SettingsView: View {
    @ObservedObject var session: SessionModel
    @StateObject private var model: SettingsModel
    @State private var showDeactivate = false
    @State private var showDelete = false
    @State private var showSafety = false
    @State private var deletePassword = ""
    @State private var deleteImmediately = false

    init(session: SessionModel) {
        self.session = session
        _model = StateObject(wrappedValue: SettingsModel(account: session.account))
    }

    var body: some View {
        Group {
            if model.loading {
                ProgressView()
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        Text("Account").font(.largeTitle.bold())
                        if !model.emailVerified {
                            Text(
                                "Your email is not verified yet. Use the link we sent to unlock posting and messaging."
                            )
                            .font(.footnote)
                            .foregroundStyle(.orange)
                        }

                        Text("Sessions").font(.title2.bold()).padding(.top, 8)
                        ForEach(model.sessions) { item in
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(
                                        "\(item.platform) · \(item.appVersion)" +
                                            (item.current ? " · this device" : "")
                                    )
                                    .font(.subheadline.bold())
                                    Text("Last used \(item.lastUsedAt.prefix(16))")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                if !item.current {
                                    Button("Revoke") {
                                        Task { await model.revoke(item) }
                                    }
                                    .buttonStyle(.bordered)
                                    .disabled(model.busy)
                                }
                            }
                            Divider()
                        }

                        Text("Your data").font(.title2.bold()).padding(.top, 8)
                        Button("Request a data export") {
                            Task { await model.requestExport() }
                        }
                        .buttonStyle(.bordered)
                        .disabled(model.busy)
                        if let export = model.exportStatus {
                            Text("State: \(export.state)").font(.caption)
                            if let urlString = export.downloadUrl,
                               let url = URL(string: urlString) {
                                Link("Download your export", destination: url)
                                    .font(.footnote)
                            }
                        }

                        Text("Notifications").font(.title2.bold()).padding(.top, 8)
                        Toggle(
                            "Quiet hours",
                            isOn: $model.notifications.quietHours.enabled
                        )
                        if model.notifications.quietHours.enabled {
                            Text(
                                "\(model.notifications.quietHours.startLocalTime)–" +
                                    "\(model.notifications.quietHours.endLocalTime) in your device timezone."
                            )
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        }
                        ForEach($model.notifications.categories) { $category in
                            VStack(alignment: .leading, spacing: 4) {
                                HStack {
                                    Text(category.category.capitalized)
                                        .font(.subheadline)
                                    Spacer()
                                    Toggle("Push", isOn: $category.push)
                                        .labelsHidden()
                                    Toggle("Email", isOn: $category.email)
                                        .labelsHidden()
                                    Toggle("In-app", isOn: $category.inApp)
                                        .labelsHidden()
                                }
                                Picker("Frequency", selection: $category.frequency) {
                                    Text("Instant").tag("instant")
                                    Text("Daily digest").tag("daily")
                                    Text("Weekly digest").tag("weekly")
                                }
                                .pickerStyle(.segmented)
                            }
                        }
                        Toggle("Show message previews in push notifications", isOn: $model.notifications.pushPreview)
                        if !model.notificationPreferencesLoaded {
                            Text(
                                model.notificationPreferencesError
                                    ?? "Notification preferences are not loaded."
                            )
                            .font(.footnote)
                            .foregroundStyle(.red)
                        }
                        Button("Save notification preferences") {
                            Task { await model.saveNotifications() }
                        }
                        .buttonStyle(.bordered)
                        .disabled(model.busy || !model.notificationPreferencesLoaded)

                        Text("Consents").font(.title2.bold()).padding(.top, 8)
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
                        }
                        Text(
                            "Terms and privacy consent cannot be withdrawn while the account exists; delete your account to withdraw them."
                        )
                        .font(.caption)
                        .foregroundStyle(.secondary)

                        Button("Open safety centre") {
                            showSafety = true
                        }
                        .buttonStyle(.bordered)
                        .frame(maxWidth: .infinity)
                        .padding(.top, 8)

                        Button("Sign out on this device") {
                            Task { await session.signOut() }
                        }
                        .buttonStyle(.bordered)
                        .frame(maxWidth: .infinity)
                        .padding(.top, 12)

                        Text("Danger zone").font(.title2.bold()).padding(.top, 12)
                        Button("Deactivate account") {
                            showDeactivate = true
                        }
                        .buttonStyle(.bordered)
                        .frame(maxWidth: .infinity)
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
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        Button("Delete account permanently") {
                            showDelete = true
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(.red)
                        .frame(maxWidth: .infinity)

                        if let error = model.errorMessage {
                            Text(error).foregroundStyle(.red).font(.footnote)
                        }
                        if let notice = model.notice {
                            Text(notice).foregroundStyle(.tint).font(.footnote)
                        }
                    }
                    .padding(24)
                    .frame(maxWidth: 560)
                    .frame(maxWidth: .infinity)
                }
            }
        }
        .task { await model.load() }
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
            SecureField("Password", text: $deletePassword)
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
                deleteImmediately
                    ? "This removes your profile, posts, media, social records and other data described in the Privacy Policy. This cannot be undone."
                    : "Access ends now and your data is scheduled for permanent deletion in 30 days. Sign in again before then to cancel. After deletion it cannot be undone."
            )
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
        NavigationStack {
            List {
                if model.loading { ProgressView() }
                if let error = model.errorMessage { Text(error).foregroundStyle(.red) }
                Text("\(model.unread) unread").font(.caption)
                Button("Mark all read") {
                    Task { await model.markAllRead() }
                }
                .disabled(model.unread == 0)
                ForEach(model.items) { item in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.type.replacingOccurrences(of: ".", with: " ").capitalized)
                            .font(.headline)
                        if let preview = item.payload["preview"] {
                            Text(preview).font(.subheadline)
                        }
                        Text(
                            "\(item.category?.capitalized ?? "Social") · " +
                                item.createdAt.prefix(16).replacingOccurrences(of: "T", with: " ")
                        )
                        .font(.caption)
                        HStack {
                            Button("Open") {
                                model.markRead(item, onOpen: onOpenLink)
                            }
                            .buttonStyle(.bordered)
                            if item.readAt == nil {
                                Text("Unread").font(.caption2).foregroundStyle(.tint)
                            }
                        }
                        Text(item.deepLink).font(.caption2).foregroundStyle(.secondary)
                    }
                    .padding(.vertical, 4)
                }
            }
            .navigationTitle("Notifications")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Refresh") { Task { await model.load() } }
                }
            }
            .task { await model.load() }
        }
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

    func submitReport() async {
        guard !targetId.trimmingCharacters(in: .whitespaces).isEmpty else {
            errorMessage = "Enter the target ID."
            return
        }
        busy = true
        do {
            _ = try await account.report(
                ReportPatch(
                    targetType: targetType,
                    targetId: targetId.trimmingCharacters(in: .whitespaces),
                    reason: reason,
                    detail: detail.isEmpty ? nil : detail
                )
            )
            targetId = ""
            detail = ""
            notice = "Report submitted for review."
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

    init(session: SessionModel) {
        self.session = session
        _model = StateObject(wrappedValue: SafetyCentreModel(account: session.account))
    }

    var body: some View {
        NavigationStack {
            Form {
                Picker("Safety section", selection: $tab) {
                    Text("Blocks").tag(0)
                    Text("Report").tag(1)
                    Text("Trusted").tag(2)
                    Text("Appeals").tag(3)
                    Text("Privacy").tag(4)
                }
                .pickerStyle(.segmented)

                if model.busy { ProgressView() }
                if let error = model.errorMessage { Text(error).foregroundStyle(.red) }
                if let notice = model.notice { Text(notice).foregroundStyle(.tint) }

                switch tab {
                case 0: blocks
                case 1: report
                case 2: trusted
                case 3: appeals
                default: privacy
                }
            }
            .navigationTitle("Safety centre")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Reload") { Task { await model.load() } }
                        .disabled(model.busy)
                }
            }
            .task { await model.load() }
        }
    }

    private var blocks: some View {
        Section("Blocked people") {
            Text(
                "Blocked people cannot contact you, see restricted profile information, appear in matching or interact in shared social features."
            )
            .font(.footnote)
            ForEach(model.blocked) { member in
                HStack {
                    VStack(alignment: .leading) {
                        Text(member.profile.displayName)
                        Text("@\(member.profile.username)").font(.caption)
                    }
                    Spacer()
                    Button("Unblock") { Task { await model.unblock(member) } }
                        .buttonStyle(.bordered)
                        .disabled(model.busy)
                }
            }
            if model.blocked.isEmpty { Text("You have not blocked anyone.") }
        }
    }

    private var report: some View {
        Group {
            Section("Report") {
                Picker("Target type", selection: $model.targetType) {
                    ForEach(model.targetTypes, id: \.self) { Text($0).tag($0) }
                }
                TextField("Target ID (UUID)", text: $model.targetId)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                Picker("Reason", selection: $model.reason) {
                    ForEach(model.reasons, id: \.self) {
                        Text($0.replacingOccurrences(of: "_", with: " ")).tag($0)
                    }
                }
                TextField("What happened? (optional)", text: $model.detail, axis: .vertical)
                    .lineLimit(3...6)
                Button("Submit report") { Task { await model.submitReport() } }
                    .disabled(model.busy)
            }
        }
    }

    private var trusted: some View {
        Group {
            Section("Trusted contacts") {
                Text(
                    "A trusted contact receives only the event details you explicitly share. Your live location is never shared."
                )
                .font(.footnote)
                ForEach(model.contacts) { contact in
                    VStack(alignment: .leading) {
                        Text(contact.name).font(.headline)
                        if let relationship = contact.relationship { Text(relationship).font(.caption) }
                        if let email = contact.email { Text(email).font(.caption) }
                        if let phone = contact.phone { Text(phone).font(.caption) }
                        Text(contact.consentConfirmed ? "Consent confirmed" : "Consent not confirmed")
                            .font(.caption)
                        HStack {
                            Button("Select") { model.selectedContactId = contact.id }
                            Button("Remove", role: .destructive) {
                                Task { await model.deleteContact(contact) }
                            }
                        }
                    }
                }
                TextField("Name", text: $model.contactName)
                TextField("Relationship (optional)", text: $model.contactRelationship)
                TextField("Email", text: $model.contactEmail)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                TextField("Phone (optional)", text: $model.contactPhone)
                    .keyboardType(.phonePad)
                Button("Save trusted contact") { Task { await model.addContact() } }
                    .disabled(model.busy)
            }
            Section("Event safety sharing") {
                TextField("Event ID (UUID)", text: $model.eventId)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                Button("Share event with selected contact") { Task { await model.shareEvent() } }
                    .disabled(model.busy)
                Button("Revoke event sharing") { Task { await model.revokeShare() } }
                    .disabled(model.busy)
            }
        }
    }

    private var appeals: some View {
        Section("Appeals") {
            Text("An independent reviewer examines the evidence for each appeal.")
                .font(.footnote)
            ForEach(model.appeals) { appeal in
                VStack(alignment: .leading) {
                    Text("Appeal \(appeal.id.uuidString.prefix(8)) · \(appeal.state)")
                        .font(.headline)
                    Text(appeal.body).font(.caption)
                    if let note = appeal.resolutionNote { Text(note).font(.caption) }
                }
            }
            TextField("Decision ID", text: $model.appealDecisionId)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            TextField("Why should this be reviewed?", text: $model.appealBody, axis: .vertical)
                .lineLimit(3...8)
            Button("Submit appeal") { Task { await model.submitAppeal() } }
                .disabled(model.busy)
        }
    }

    private var privacy: some View {
        Section("Privacy requests") {
            ForEach(model.privacyRequests) { request in
                VStack(alignment: .leading) {
                    Text("\(request.kind.capitalized) · \(request.state)").font(.headline)
                    Text(request.body).font(.caption)
                    Text(request.createdAt.prefix(10)).font(.caption2)
                }
            }
            Picker("Request type", selection: $model.privacyKind) {
                ForEach(model.privacyKinds, id: \.self) { Text($0.capitalized).tag($0) }
            }
            TextField("Describe your request", text: $model.privacyBody, axis: .vertical)
                .lineLimit(3...8)
            Button("Submit privacy request") { Task { await model.submitPrivacyRequest() } }
                .disabled(model.busy)
        }
    }
}
