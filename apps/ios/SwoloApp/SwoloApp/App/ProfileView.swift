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
            try await account.completeAvatar(mediaID: ticket.mediaId)
            try await account.setAvatar(mediaID: ticket.mediaId)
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
                    VStack(alignment: .leading, spacing: 18) {
                        headerSection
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

    private var locationLine: String {
        let parts = [model.city, model.region, model.countryCode.uppercased()]
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        return parts.isEmpty ? "SWOLO member" : parts.joined(separator: " · ")
    }

    /// The reference profile: handle bar, ringed portrait, counts, serif name,
    /// four actions and a strip of index highlights. All of it is live data or
    /// navigation to a real screen; nothing is decorative placeholder content.
    private var headerSection: some View {
        let photoActionTitle = model.avatarBusy ? "Uploading…" : "Change photo"
        return VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 4) {
                Text("@\(model.originalUsername)")
                    .swoloFont(14, weight: .semibold)
                    .foregroundStyle(SwoloPalette.textPrimary)
                Spacer(minLength: 8)
                SwoloIconButton("bell", label: "Alerts", action: onOpenAlerts)
                SwoloIconButton("line.3.horizontal", label: "Account and settings", action: onOpenAccount)
            }

            SwoloCrestAvatar(
                url: model.avatarUrl.flatMap(URL.init(string:)),
                name: model.displayName.isEmpty ? model.originalUsername : model.displayName,
                size: 88
            )
            .overlay(alignment: .bottomTrailing) {
                PhotosPicker(selection: $photoItem, matching: .images) {
                    Image(systemName: "plus")
                        .font(SwoloType.meta.weight(.semibold))
                        .foregroundStyle(SwoloPalette.tanInk)
                        .frame(width: 26, height: 26)
                        .background(SwoloPalette.tan, in: Circle())
                        .overlay(Circle().stroke(SwoloPalette.ink, lineWidth: 3))
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .disabled(model.avatarBusy)
                .accessibilityLabel("Change profile photo")
                .padding(.trailing, -6)
            }

            HStack(alignment: .top, spacing: 0) {
                SwoloStat(value: compact(model.sections.connections), label: "Connections")
                    .frame(maxWidth: .infinity, alignment: .leading)
                SwoloStat(value: compact(model.sections.clubs), label: "Clubs")
                    .frame(maxWidth: .infinity, alignment: .leading)
                SwoloStat(value: compact(model.sections.crews), label: "Crews")
                    .frame(maxWidth: .infinity, alignment: .leading)
            }

            VStack(alignment: .leading, spacing: 5) {
                Text(headerName)
                    .swoloDisplay(30)
                    .foregroundStyle(SwoloPalette.textPrimary)
                    .lineLimit(2)
                    .minimumScaleFactor(0.7)
                Text(locationLine)
                    .swoloMeta()
                let bio = model.bio.trimmingCharacters(in: .whitespacesAndNewlines)
                if !bio.isEmpty {
                    Text(bio)
                        .font(SwoloType.body)
                        .foregroundStyle(SwoloPalette.textSecondary)
                        .lineLimit(3)
                }
            }

            HStack(spacing: 6) {
                PhotosPicker(selection: $photoItem, matching: .images) {
                    Text(photoActionTitle)
                        .font(SwoloType.label.weight(.semibold))
                        .foregroundStyle(SwoloPalette.textInverse)
                        .frame(maxWidth: .infinity)
                        .frame(height: SwoloMetrics.controlHeight)
                        .background(SwoloPalette.paper)
                        .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
                }
                .disabled(model.avatarBusy)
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

                ShareLink(
                    item: profileShareURL,
                    subject: Text("Find me on SWOLO"),
                    message: Text("Follow me on SWOLO.")
                ) {
                    Text("Share")
                        .swoloFont(13, weight: .semibold)
                        .foregroundStyle(SwoloPalette.textPrimary)
                        .frame(maxWidth: .infinity)
                        .frame(height: SwoloMetrics.controlHeight)
                        .overlay(
                            RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                                .stroke(SwoloPalette.hairlineStrong, lineWidth: 1)
                        )
                }
            }

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 14) {
                    indexHighlight("Account", icon: "line.3.horizontal", action: onOpenAccount)
                    indexHighlight("Check-ins", icon: "mappin.and.ellipse", action: onOpenCheckIns)
                    indexHighlight("Alerts", icon: "bell", action: onOpenAlerts)
                    indexHighlight("Safety", icon: "shield", action: onOpenSafety)
                    PhotosPicker(selection: $photoItem, matching: .images) {
                        VStack(spacing: 7) {
                            Image(systemName: "camera")
                                .font(SwoloType.body)
                                .foregroundStyle(SwoloPalette.textPrimary)
                                .frame(width: 54, height: 54)
                                .overlay(Circle().stroke(SwoloPalette.hairlineStrong, lineWidth: 1))
                            Text("Photo")
                                .font(SwoloType.meta)
                                .textCase(.uppercase)
                                .tracking(0.9)
                                .foregroundStyle(SwoloPalette.textTertiary)
                        }
                        .frame(width: 62)
                        .contentShape(Rectangle())
                    }
                    .disabled(model.avatarBusy)
                }
                .padding(.vertical, 2)
            }

            if !selectedActivityNames.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(selectedActivityNames.prefix(6), id: \.self) { name in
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

            SwoloPosterTile(
                tone: .tan,
                eyebrow: "Your season",
                title: "\(compact(model.sections.posts)) posts · \(compact(model.sections.upcomingActivities)) upcoming",
                footnote: "SWOLO activity",
                metric: compact(model.sections.completedCommunityEvents),
                unit: "completed"
            )
            .frame(height: 126)

            Rectangle()
                .fill(SwoloPalette.hairline)
                .frame(height: 1)
        }
    }

    /// Short count for six values in two rows, as the reference uses 48.2K.
    private func compact(_ value: Int) -> String {
        switch value {
        case 1_000_000...: return String(format: "%.1fM", Double(value) / 1_000_000)
        case 10_000...: return String(format: "%.1fK", Double(value) / 1_000)
        default: return "\(value)"
        }
    }

    private func indexHighlight(
        _ title: String,
        icon: String,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            indexHighlightLabel(title, icon: icon)
        }
        .buttonStyle(.plain)
    }

    private func indexHighlightLabel(_ title: String, icon: String) -> some View {
        VStack(spacing: 7) {
            Image(systemName: icon)
                .swoloFont(17, weight: .regular)
                .foregroundStyle(SwoloPalette.textPrimary)
                .frame(width: 54, height: 54)
                .overlay(Circle().stroke(SwoloPalette.hairlineStrong, lineWidth: 1))
            Text(title)
                .font(SwoloType.meta)
                .textCase(.uppercase)
                .tracking(0.9)
                .foregroundStyle(SwoloPalette.textTertiary)
        }
        .frame(width: 62)
        .contentShape(Rectangle())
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
