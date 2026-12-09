import CryptoKit
import PhotosUI
import SwiftUI
import UIKit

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

    init(account: AccountAPIClient) {
        _model = StateObject(wrappedValue: ProfileModel(account: account))
    }

    var body: some View {
        Group {
            if model.loading {
                ProgressView()
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        Text("Profile").font(.largeTitle.bold())
                        Text("@\(model.originalUsername)").foregroundStyle(.secondary)

                        HStack(spacing: 14) {
                            AsyncImage(url: model.avatarUrl.flatMap(URL.init(string:))) { image in
                                image.resizable().scaledToFill()
                            } placeholder: {
                                Circle().fill(.quaternary)
                            }
                            .frame(width: 72, height: 72)
                            .clipShape(Circle())
                            PhotosPicker(selection: $photoItem, matching: .images) {
                                Text(model.avatarBusy ? "Uploading…" : "Change profile photo")
                            }
                            .buttonStyle(.bordered)
                            .disabled(model.avatarBusy)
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

                        TextField("Username", text: $model.username)
                            .textFieldStyle(.roundedBorder)
                            .textInputAutocapitalization(.never)
                        Text("3–30 lowercase letters, numbers or underscores.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        Button("Save username") {
                            Task { await model.saveUsername() }
                        }
                        .buttonStyle(.bordered)
                        .disabled(model.saving || model.username == model.originalUsername)

                        if !model.emailVerified {
                            Text(
                                "Verify your email from the link we sent to unlock posting and messaging."
                            )
                            .font(.footnote)
                            .foregroundStyle(.orange)
                        }

                        TextField("Display name", text: $model.displayName)
                            .textFieldStyle(.roundedBorder)
                        TextField("Bio", text: $model.bio, axis: .vertical)
                            .textFieldStyle(.roundedBorder)
                        TextField("City", text: $model.city)
                            .textFieldStyle(.roundedBorder)
                        TextField("Region", text: $model.region)
                            .textFieldStyle(.roundedBorder)
                        TextField("Country code", text: $model.countryCode)
                            .textFieldStyle(.roundedBorder)
                            .textInputAutocapitalization(.characters)
                        TextField("Timezone", text: $model.timezone)
                            .textFieldStyle(.roundedBorder)
                        Button("Save profile") {
                            Task { await model.saveProfile() }
                        }
                        .buttonStyle(.borderedProminent)
                        .disabled(model.saving)

                        Text("Activities").font(.title2.bold()).padding(.top, 8)
                        Text("Choose what you train; clear all to remove your interests.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        LazyVGrid(
                            columns: [GridItem(.adaptive(minimum: 130), spacing: 8)],
                            alignment: .leading,
                            spacing: 8
                        ) {
                            ForEach(model.availableActivities) { activity in
                                Button {
                                    model.toggleActivity(activity.id)
                                } label: {
                                    HStack {
                                        Text(activity.name).font(.caption)
                                        Spacer()
                                        if model.selectedActivities.contains(activity.id) {
                                            Image(systemName: "checkmark")
                                        }
                                    }
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 8)
                                    .background(
                                        model.selectedActivities.contains(activity.id)
                                            ? Color.accentColor.opacity(0.2)
                                            : Color.secondary.opacity(0.1)
                                    )
                                    .clipShape(Capsule())
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        Button("Save activities") {
                            Task { await model.saveActivities() }
                        }
                        .buttonStyle(.bordered)
                        .disabled(model.saving)

                        Text("Activity").font(.title2.bold()).padding(.top, 8)
                        HStack {
                            count("Clubs", model.sections.clubs)
                            count("Crews", model.sections.crews)
                            count("Connections", model.sections.connections)
                        }
                        HStack {
                            count("Posts", model.sections.posts)
                            count("Upcoming", model.sections.upcomingActivities)
                            count("Completed", model.sections.completedCommunityEvents)
                        }

                        Text("Training preferences").font(.title2.bold()).padding(.top, 8)
                        Text(
                            "Used for matching and suggestions when those features ship."
                        )
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        picker(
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
                        }
                        picker(
                            "Group size",
                            selection: $model.preferences.groupSizePreference,
                            options: ["one_to_one", "small_group", "large_group", "any"]
                        )
                        picker(
                            "Social intent",
                            selection: $model.preferences.socialIntent,
                            options: ["train_only", "socialise", "both"]
                        )
                        picker(
                            "Frequency",
                            selection: $model.preferences.frequency,
                            options: ["occasionally", "weekly", "several_times_week", "daily"]
                        )
                        picker(
                            "Training partner",
                            selection: $model.preferences.partnerPreference,
                            options: ["regular", "occasional", "both"]
                        )
                        picker(
                            "Community",
                            selection: $model.preferences.communityPreference,
                            options: ["clubs", "crews", "both", "none"]
                        )
                        Button("Save training preferences") {
                            Task { await model.savePreferences() }
                        }
                        .buttonStyle(.borderedProminent)
                        .disabled(model.saving)

                        Text("Privacy").font(.title2.bold()).padding(.top, 8)
                        Text(
                            "These choices are saved to your account. Features that use them enforce them as they ship."
                        )
                        .font(.caption)
                        .foregroundStyle(.secondary)

                        picker(
                            "Who can see your profile",
                            selection: $model.privacy.profileVisibility,
                            options: ["public", "followers", "connections", "private"]
                        )
                        Toggle("Appear in discovery", isOn: $model.privacy.discoverable)
                        Toggle(
                            "Approve new followers",
                            isOn: $model.privacy.followerApprovalRequired
                        )
                        picker(
                            "Who can message you",
                            selection: $model.privacy.messagingPolicy,
                            options: ["nobody", "connections", "followers", "everyone"]
                        )
                        picker(
                            "Training availability",
                            selection: $model.privacy.availabilityVisibility,
                            options: ["nobody", "connections", "followers", "public"]
                        )
                        picker(
                            "Venue check-ins",
                            selection: $model.privacy.checkinVisibility,
                            options: ["private", "connections", "followers", "public"]
                        )
                        picker(
                            "Online presence",
                            selection: $model.privacy.presenceVisibility,
                            options: ["nobody", "connections", "followers"]
                        )
                        Toggle(
                            "Exclude me from matching recommendations",
                            isOn: $model.privacy.matchingOptOut
                        )
                        Toggle(
                            "Learn my training routine",
                            isOn: $model.privacy.routineLearningEnabled
                        )
                        Button("Save privacy") {
                            Task { await model.savePrivacy() }
                        }
                        .buttonStyle(.borderedProminent)
                        .disabled(model.saving)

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
    }

    private func count(_ label: String, _ value: Int) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(value)").font(.title3.bold())
            Text(label).font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func picker(
        _ label: String,
        selection: Binding<String>,
        options: [String]
    ) -> some View {
        Picker(label, selection: selection) {
            ForEach(options, id: \.self) { option in
                Text(option.replacingOccurrences(of: "_", with: " ")).tag(option)
            }
        }
        .pickerStyle(.menu)
    }
}

private extension String {
    var profileNilIfEmpty: String? {
        isEmpty ? nil : self
    }
}
