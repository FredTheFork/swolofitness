import CryptoKit
import PhotosUI
import SwiftUI
import UIKit
import SwoloUI

@MainActor
final class ProfileModel: ObservableObject {
    @Published var loading = true
    @Published var saving = false
    @Published var avatarBusy = false
    @Published var avatarUrl: String?
    @Published var errorMessage: String?
    @Published var notice: String?
    @Published var username = ""
    @Published var originalUsername = ""
    @Published var availableActivities: [TaxonomyNodeDTO] = []
    @Published var selectedActivities: Set<String> = []
    @Published var displayName = ""
    @Published var bio = ""
    @Published var city = ""
    @Published var region = ""
    @Published var countryCode = ""
    @Published var timezone = TimeZone.current.identifier
    @Published var emailVerified = true
    @Published var sections = ProfileSectionsDTO(
        clubs: 0,
        crews: 0,
        connections: 0,
        posts: 0,
        upcomingActivities: 0,
        completedCommunityEvents: 0
    )
    @Published var preferences = TrainingPreferencesDTO.defaults
    @Published var privacy = PrivacyDTO(
        profileVisibility: "public",
        discoverable: true,
        followerApprovalRequired: false,
        messagingPolicy: "followers",
        availabilityVisibility: "followers",
        checkinVisibility: "connections",
        presenceVisibility: "followers",
        matchingOptOut: false,
        routineLearningEnabled: false
    )

    private let account: AccountAPIClient

    init(account: AccountAPIClient) {
        self.account = account
    }

    func load() async {
        loading = true
        errorMessage = nil
        do {
            let me = try await account.me()
            let profile = try await account.profile(username: me.profile.username)
            let privacy = try await account.privacy()
            let preferences = try await account.preferences()
            let taxonomy = try await account.taxonomy()
            let interests = try await account.activities()
            username = me.profile.username
            originalUsername = me.profile.username
            availableActivities = taxonomy.data.filter {
                $0.nodeType == "subcategory" && $0.isActive
            }
            selectedActivities = Set(interests.data.map(\.activityNodeId))
            emailVerified = me.emailVerified
            displayName = profile.displayName
            bio = profile.bio ?? ""
            city = profile.city ?? ""
            region = profile.region ?? ""
            countryCode = profile.countryCode ?? ""
            timezone = profile.timezone
            avatarUrl = profile.avatarUrl
            sections = profile.sections ?? sections
            self.privacy = privacy
            self.preferences = preferences
        } catch {
            errorMessage = error.localizedDescription
        }
        loading = false
    }

    func uploadAvatar(image: UIImage) async {
        guard let data = image.jpegData(compressionQuality: 0.85) else {
            errorMessage = "Could not prepare that photo."
            return
        }
        guard data.count <= 5 * 1024 * 1024 else {
            errorMessage = "Choose a photo under 5 MB."
            return
        }
        avatarBusy = true
        errorMessage = nil
        notice = nil
        do {
            let checksum = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
            let ticket = try await account.createAvatarTicket(
                contentType: "image/jpeg",
                byteSize: data.count,
                checksumSha256: checksum
            )
            try await account.uploadAvatar(ticket: ticket, data: data, contentType: "image/jpeg")
            try await account.completeAvatar(mediaId: ticket.mediaId)
            try await account.setAvatar(mediaId: ticket.mediaId)
            let profile = try await account.profile(username: originalUsername)
            avatarUrl = profile.avatarUrl
            notice = "Profile photo updated."
        } catch {
            errorMessage = error.localizedDescription
        }
        avatarBusy = false
    }

    func saveProfile() async {
        let name = displayName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else {
            errorMessage = "A display name is required."
            return
        }
        let code = countryCode.uppercased()
        if !code.isEmpty,
           code.range(of: "^[A-Z]{2}$", options: .regularExpression) == nil {
            errorMessage = "Use a two-letter country code such as GB."
            return
        }
        saving = true
        errorMessage = nil
        notice = nil
        do {
            try await account.updateProfile(
                ProfilePatch(
                    displayName: name,
                    bio: bio.trimmingCharacters(in: .whitespacesAndNewlines).profileNilIfEmpty,
                    city: city.trimmingCharacters(in: .whitespacesAndNewlines).profileNilIfEmpty,
                    region: region.trimmingCharacters(in: .whitespacesAndNewlines).profileNilIfEmpty,
                    countryCode: code.profileNilIfEmpty,
                    timezone: timezone
                )
            )
            notice = "Profile saved."
        } catch {
            errorMessage = error.localizedDescription
        }
        saving = false
    }

    func toggleActivity(_ id: String) {
        if selectedActivities.contains(id) {
            selectedActivities.remove(id)
        } else {
            selectedActivities.insert(id)
        }
    }

    func saveUsername() async {
        let next = username.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard next.range(of: "^[a-z0-9_]{3,30}$", options: .regularExpression) != nil else {
            errorMessage = "Usernames are 3–30 lowercase letters, numbers or underscores."
            return
        }
        guard next != originalUsername else { return }
        saving = true
        errorMessage = nil
        notice = nil
        do {
            try await account.changeUsername(next)
            username = next
            originalUsername = next
            notice = "Username saved."
        } catch {
            errorMessage = error.localizedDescription
        }
        saving = false
    }

    func saveActivities() async {
        saving = true
        errorMessage = nil
        notice = nil
        do {
            try await account.setActivities(
                ActivitiesDTO(
                    data: selectedActivities.map {
                        ActivityInterestDTO(
                            activityNodeId: $0,
                            experienceLevel: "beginner",
                            isFavourite: false
                        )
                    }
                )
            )
            notice = "Activities saved."
        } catch {
            errorMessage = error.localizedDescription
        }
        saving = false
    }

    func savePreferences() async {
        saving = true
        errorMessage = nil
        notice = nil
        do {
            try await account.savePreferences(preferences)
            notice = "Training preferences saved."
        } catch {
            errorMessage = error.localizedDescription
        }
        saving = false
    }

    func savePrivacy() async {
        saving = true
        errorMessage = nil
        notice = nil
        do {
            try await account.savePrivacy(privacy)
            notice = "Privacy settings saved."
        } catch {
            errorMessage = error.localizedDescription
        }
        saving = false
    }
}

@MainActor
struct ProfileView: View {
    @StateObject private var model: ProfileModel
    @State private var photoItem: PhotosPickerItem?
    private let onOpenAccount: () -> Void
    private let onOpenCheckIns: () -> Void
    private let onOpenAlerts: () -> Void
    private let onOpenSafety: () -> Void

    init(
        account: AccountAPIClient,
        onOpenAccount: @escaping () -> Void = {},
        onOpenCheckIns: @escaping () -> Void = {},
        onOpenAlerts: @escaping () -> Void = {},
        onOpenSafety: @escaping () -> Void = {}
    ) {
        _model = StateObject(wrappedValue: ProfileModel(account: account))
        self.onOpenAccount = onOpenAccount
        self.onOpenCheckIns = onOpenCheckIns
        self.onOpenAlerts = onOpenAlerts
        self.onOpenSafety = onOpenSafety
    }

    var body: some View {
        Group {
            if model.loading {
                SwoloLaunchView()
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        headerSection
                        accountMenuCard
                        identityCard
                        activitiesCard
                        preferencesCard
                        privacyCard
                        if let error = model.errorMessage {
                            SwoloNotice(error, isError: true)
                        }
                        if let notice = model.notice {
                            SwoloNotice(notice)
                        }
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
    }

    // MARK: - Header

    /// The reference profile header: the member's photograph with the identity
    /// card overlapping it. A member with no photo gets a compact band with their
    /// initial, so the page never opens on an empty panel.
    private var headerSection: some View {
        headerCard
            .padding(.top, model.avatarUrl == nil ? 132 : 294)
            .background(alignment: .top) {
                headerBackdrop
                    .frame(height: model.avatarUrl == nil ? 180 : 340)
                    .padding(.horizontal, -SwoloMetrics.screenPadding)
                    .padding(.top, -10)
            }
    }

    private var headerInitial: String {
        let name = model.displayName.trimmingCharacters(in: .whitespacesAndNewlines)
        let source = name.isEmpty ? model.originalUsername : name
        return source.first.map { String($0).uppercased() } ?? "S"
    }

    private var headerBackdrop: some View {
        ZStack(alignment: .bottomLeading) {
            AsyncImage(url: model.avatarUrl.flatMap(URL.init(string:))) { phase in
                if case .success(let image) = phase {
                    image
                        .resizable()
                        .scaledToFill()
                } else {
                    SwoloPalette.inkElevated
                }
            }
            if model.avatarUrl == nil {
                Text(headerInitial)
                    .swoloDisplay(160)
                    .foregroundStyle(SwoloPalette.textPrimary.opacity(0.06))
                    .padding(.leading, 16)
                    .padding(.bottom, 24)
            }
            LinearGradient(
                stops: [
                    .init(color: SwoloPalette.ink.opacity(0.20), location: 0),
                    .init(color: SwoloPalette.ink.opacity(0.55), location: 0.62),
                    .init(color: SwoloPalette.ink, location: 1)
                ],
                startPoint: .top,
                endPoint: .bottom
            )
        }
        .frame(maxWidth: .infinity)
        .clipped()
    }

    private var profileShareURL: URL {
        URL(string: "https://swolo.app/u/\(model.originalUsername)")
            ?? URL(fileURLWithPath: "/")
    }

    private var headerName: String {
        let name = model.displayName.trimmingCharacters(in: .whitespacesAndNewlines)
        return name.isEmpty ? "@\(model.originalUsername)" : name
    }

    private var selectedActivityNames: [String] {
        model.availableActivities
            .filter { model.selectedActivities.contains($0.id) }
            .map(\.name)
    }

    private var headerCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top, spacing: 14) {
                SwoloAvatar(url: model.avatarUrl.flatMap(URL.init(string:)), size: 84)
                    .overlay(Circle().stroke(SwoloPalette.inkElevated, lineWidth: 3))
                VStack(alignment: .leading, spacing: 4) {
                    Text(headerName)
                        .swoloDisplay(32)
                        .foregroundStyle(SwoloPalette.textPrimary)
                        .lineLimit(2)
                        .minimumScaleFactor(0.7)
                    if !model.displayName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        Text("@\(model.originalUsername)")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                    }
                    PhotosPicker(selection: $photoItem, matching: .images) {
                        Text(model.avatarBusy ? "Uploading…" : "Change photo")
                            .font(SwoloType.label)
                            .foregroundStyle(SwoloPalette.textPrimary)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(SwoloPalette.glass)
                            .clipShape(Capsule())
                            .overlay(Capsule().stroke(SwoloPalette.hairline, lineWidth: 1))
                    }
                    .disabled(model.avatarBusy)
                    ShareLink(
                        item: profileShareURL,
                        subject: Text("Find me on SWOLO"),
                        message: Text("Follow me on SWOLO.")
                    ) {
                        Text("Share profile")
                            .font(SwoloType.label)
                            .foregroundStyle(SwoloPalette.textPrimary)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(SwoloPalette.glass)
                            .clipShape(Capsule())
                            .overlay(Capsule().stroke(SwoloPalette.hairline, lineWidth: 1))
                    }
                    .onChange(of: photoItem) { _, item in
                        guard let item else { return }
                        Task {
                            if let data = try? await item.loadTransferable(type: Data.self),
                               let image = UIImage(data: data) {
                                await model.uploadAvatar(image: image)
                            }
                            photoItem = nil
                        }
                    }
                }
                Spacer(minLength: 0)
            }
            let bio = model.bio.trimmingCharacters(in: .whitespacesAndNewlines)
            if !bio.isEmpty {
                Text(bio)
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
                    .lineLimit(3)
            }
            if !selectedActivityNames.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(selectedActivityNames.prefix(4), id: \.self) { name in
                            SwoloChip(name)
                        }
                    }
                }
            }
            if !model.emailVerified {
                SwoloNotice(
                    "Verify your email from the link we sent to unlock posting and messaging.",
                    isError: true
                )
            }
            if model.avatarUrl == nil
                && model.displayName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                SwoloNotice(
                    "Add a photo and a display name so people recognise you at a session."
                )
            }
            HStack(spacing: 0) {
                SwoloStat(value: "\(model.sections.connections)", label: "Connections")
                    .frame(maxWidth: .infinity, alignment: .leading)
                SwoloStat(value: "\(model.sections.clubs)", label: "Clubs")
                    .frame(maxWidth: .infinity, alignment: .leading)
                SwoloStat(value: "\(model.sections.crews)", label: "Crews")
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            HStack(spacing: 0) {
                SwoloStat(value: "\(model.sections.posts)", label: "Posts")
                    .frame(maxWidth: .infinity, alignment: .leading)
                SwoloStat(value: "\(model.sections.upcomingActivities)", label: "Upcoming")
                    .frame(maxWidth: .infinity, alignment: .leading)
                SwoloStat(value: "\(model.sections.completedCommunityEvents)", label: "Completed")
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .padding(SwoloMetrics.cardPadding)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous)
                .stroke(SwoloPalette.hairline, lineWidth: 1)
        )
    }

    /// Everything that used to be its own primary tab lives here, one tap from
    /// the member's own profile.
    private var accountMenuCard: some View {
        SwoloCard {
            SwoloSectionHeader("Your account")
            SwoloListRow(
                "Account & sessions",
                systemImage: "gearshape",
                action: onOpenAccount
            )
            SwoloDivider()
            SwoloListRow(
                "Check-ins",
                systemImage: "mappin.and.ellipse",
                action: onOpenCheckIns
            )
            SwoloDivider()
            SwoloListRow("Alerts", systemImage: "bell", action: onOpenAlerts)
            SwoloDivider()
            SwoloListRow("Safety centre", systemImage: "shield", action: onOpenSafety)
        }
    }

    // MARK: - Identity

    private var identityCard: some View {
        SwoloCard {
            SwoloSectionHeader("Identity")
            TextField("Username", text: $model.username)
                .textFieldStyle(SwoloFieldStyle())
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            Text("3–30 lowercase letters, numbers or underscores.")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
            HStack {
                SwoloChip("Save username", systemImage: "checkmark") {
                    Task { await model.saveUsername() }
                }
                .disabled(model.saving || model.username == model.originalUsername)
                Spacer()
            }
            TextField("Display name", text: $model.displayName)
                .textFieldStyle(SwoloFieldStyle())
            TextField("Bio", text: $model.bio, axis: .vertical)
                .lineLimit(3...6)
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
            HStack(spacing: 10) {
                TextField("City", text: $model.city)
                    .textFieldStyle(SwoloFieldStyle())
                TextField("Region", text: $model.region)
                    .textFieldStyle(SwoloFieldStyle())
            }
            HStack(spacing: 10) {
                TextField("Country code", text: $model.countryCode)
                    .textFieldStyle(SwoloFieldStyle())
                    .textInputAutocapitalization(.characters)
                TextField("Timezone", text: $model.timezone)
                    .textFieldStyle(SwoloFieldStyle())
            }
            SwoloPrimaryButton("Save profile", busy: model.saving) {
                Task { await model.saveProfile() }
            }
            .disabled(model.saving)
        }
    }

    // MARK: - Activities

    private var activitiesCard: some View {
        SwoloCard {
            SwoloSectionHeader("What you train")
            Text("Choose what you train; clear all to remove your interests.")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
            LazyVGrid(
                columns: [GridItem(.adaptive(minimum: 130), spacing: 8)],
                alignment: .leading,
                spacing: 8
            ) {
                ForEach(model.availableActivities) { activity in
                    SwoloChip(
                        activity.name,
                        selected: model.selectedActivities.contains(activity.id)
                    ) {
                        model.toggleActivity(activity.id)
                    }
                }
            }
            SwoloSecondaryButton("Save activities") {
                Task { await model.saveActivities() }
            }
            .disabled(model.saving)
        }
    }

    // MARK: - Preferences

    private var preferencesCard: some View {
        SwoloCard {
            SwoloSectionHeader("Training preferences")
            Text("Used for matching and suggestions when those features ship.")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
            settingRow(
                "Intensity",
                selection: $model.preferences.intensity,
                options: ["low", "moderate", "high", "any"]
            )
            ForEach(["gym", "outdoor", "studio", "home"], id: \.self) { option in
                Toggle(
                    option.capitalized,
                    isOn: Binding(
                        get: { model.preferences.environment.contains(option) },
                        set: { selected in
                            if selected {
                                model.preferences.environment.append(option)
                            } else {
                                model.preferences.environment.removeAll { $0 == option }
                            }
                        }
                    )
                )
                .font(SwoloType.body)
                .foregroundStyle(SwoloPalette.textPrimary)
                .tint(SwoloPalette.accent)
            }
            settingRow(
                "Group size",
                selection: $model.preferences.groupSizePreference,
                options: ["one_to_one", "small_group", "large_group", "any"]
            )
            settingRow(
                "Social intent",
                selection: $model.preferences.socialIntent,
                options: ["train_only", "socialise", "both"]
            )
            settingRow(
                "Frequency",
                selection: $model.preferences.frequency,
                options: ["occasionally", "weekly", "several_times_week", "daily"]
            )
            settingRow(
                "Training partner",
                selection: $model.preferences.partnerPreference,
                options: ["regular", "occasional", "both"]
            )
            settingRow(
                "Community",
                selection: $model.preferences.communityPreference,
                options: ["clubs", "crews", "both", "none"]
            )
            SwoloPrimaryButton("Save training preferences", busy: model.saving) {
                Task { await model.savePreferences() }
            }
            .disabled(model.saving)
        }
    }

    // MARK: - Privacy

    private var privacyCard: some View {
        SwoloCard {
            SwoloSectionHeader("Privacy")
            Text("These choices are saved to your account. Features that use them enforce them as they ship.")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
            settingRow(
                "Who can see your profile",
                selection: $model.privacy.profileVisibility,
                options: ["public", "followers", "connections", "private"]
            )
            privacyToggle("Appear in discovery", isOn: $model.privacy.discoverable)
            privacyToggle("Approve new followers", isOn: $model.privacy.followerApprovalRequired)
            settingRow(
                "Who can message you",
                selection: $model.privacy.messagingPolicy,
                options: ["nobody", "connections", "followers", "everyone"]
            )
            settingRow(
                "Training availability",
                selection: $model.privacy.availabilityVisibility,
                options: ["nobody", "connections", "followers", "public"]
            )
            settingRow(
                "Venue check-ins",
                selection: $model.privacy.checkinVisibility,
                options: ["private", "connections", "followers", "public"]
            )
            settingRow(
                "Online presence",
                selection: $model.privacy.presenceVisibility,
                options: ["nobody", "connections", "followers"]
            )
            privacyToggle(
                "Exclude me from matching recommendations",
                isOn: $model.privacy.matchingOptOut
            )
            privacyToggle("Learn my training routine", isOn: $model.privacy.routineLearningEnabled)
            SwoloPrimaryButton("Save privacy", busy: model.saving) {
                Task { await model.savePrivacy() }
            }
            .disabled(model.saving)
        }
    }

    private func privacyToggle(_ label: String, isOn: Binding<Bool>) -> some View {
        Toggle(label, isOn: isOn)
            .font(SwoloType.body)
            .foregroundStyle(SwoloPalette.textPrimary)
            .tint(SwoloPalette.accent)
    }

    private func settingRow(
        _ label: String,
        selection: Binding<String>,
        options: [String]
    ) -> some View {
        HStack {
            Text(label)
                .font(SwoloType.body)
                .foregroundStyle(SwoloPalette.textSecondary)
            Spacer(minLength: 8)
            Picker(label, selection: selection) {
                ForEach(options, id: \.self) { option in
                    Text(option.replacingOccurrences(of: "_", with: " ")).tag(option)
                }
            }
            .pickerStyle(.menu)
            .labelsHidden()
            .tint(SwoloPalette.textPrimary)
        }
        .padding(.vertical, 2)
    }
}

private extension String {
    var profileNilIfEmpty: String? {
        isEmpty ? nil : self
    }
}
