import SwiftUI

@MainActor
final class OnboardingModel: ObservableObject {
    @Published var loading = true
    @Published var saving = false
    @Published var errorMessage: String?
    @Published var username = ""
    @Published var displayName = ""
    @Published var bio = ""
    @Published var city = ""
    @Published var region = ""
    @Published var countryCode = ""
    @Published var timezone = TimeZone.current.identifier
    @Published var activities: [TaxonomyNodeDTO] = []
    @Published var selected: Set<String> = []
    @Published var preferences = TrainingPreferencesDTO.defaults
    @Published var venueQuery = ""
    @Published var venueResults: [VenueOptionDTO] = []
    @Published var selectedVenue: VenueOptionDTO?

    private let account: AccountAPIClient
    private var originalUsername = ""

    init(account: AccountAPIClient) {
        self.account = account
    }

    func load() async {
        loading = true
        errorMessage = nil
        do {
            let me = try await account.me()
            let profile = try await account.profile(username: me.profile.username)
            let taxonomy = try await account.taxonomy()
            let preferences = try await account.preferences()
            username = me.profile.username
            originalUsername = me.profile.username
            displayName = profile.displayName
            bio = profile.bio ?? ""
            city = profile.city ?? ""
            region = profile.region ?? ""
            countryCode = profile.countryCode ?? ""
            timezone = profile.timezone
            activities = taxonomy.data.filter { $0.nodeType == "subcategory" && $0.isActive }
            self.preferences = preferences
        } catch {
            errorMessage = error.localizedDescription
        }
        loading = false
    }

    func toggle(_ id: String) {
        if selected.contains(id) {
            selected.remove(id)
        } else {
            selected.insert(id)
        }
    }

    func searchVenues() async {
        let query = venueQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty else {
            venueResults = []
            return
        }
        do {
            venueResults = try await account.searchVenues(query: query).data
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func submit() async -> Bool {
        let trimmedName = displayName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedName.isEmpty else {
            errorMessage = "A display name is required."
            return false
        }
        guard username.range(of: "^[a-z0-9_]{3,30}$", options: .regularExpression) != nil else {
            errorMessage = "Usernames are 3–30 lowercase letters, numbers or underscores."
            return false
        }
        let code = countryCode.uppercased()
        if !code.isEmpty,
           code.range(of: "^[A-Z]{2}$", options: .regularExpression) == nil {
            errorMessage = "Use a two-letter country code such as GB."
            return false
        }
        saving = true
        errorMessage = nil
        do {
            if username != originalUsername {
                try await account.changeUsername(username)
            }
            try await account.updateProfile(
                ProfilePatch(
                    displayName: trimmedName,
                    bio: bio.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
                    city: city.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
                    region: region.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
                    countryCode: code.nilIfEmpty,
                    timezone: timezone
                )
            )
            try await account.savePreferences(preferences)
            if let venue = selectedVenue {
                // Fail closed: if the existing set cannot be read, do not replace
                // it with a single venue and delete everything else.
                let existing = try await account.favouriteVenues().map(\.id)
                try await account.setFavouriteVenues(Array(Set(existing + [venue.id])))
            }
            if !selected.isEmpty {
                try await account.setActivities(
                    ActivitiesDTO(
                        data: selected.map {
                            ActivityInterestDTO(
                                activityNodeId: $0,
                                experienceLevel: "beginner",
                                isFavourite: false
                            )
                        }
                    )
                )
            }
            saving = false
            return true
        } catch {
            errorMessage = error.localizedDescription
            saving = false
            return false
        }
    }
}

@MainActor
struct OnboardingView: View {
    @StateObject private var model: OnboardingModel
    let onComplete: () -> Void

    init(account: AccountAPIClient, onComplete: @escaping () -> Void) {
        _model = StateObject(wrappedValue: OnboardingModel(account: account))
        self.onComplete = onComplete
    }

    var body: some View {
        Group {
            if model.loading {
                ProgressView()
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        Text("Set up your profile").font(.largeTitle.bold())
                        Text(
                            "Only a display name and username are required. Everything else can wait."
                        )
                        .font(.footnote)
                        .foregroundStyle(.secondary)

                        labelled("Display name", text: $model.displayName)
                        labelled("Username", text: $model.username)
                            .textInputAutocapitalization(.never)
                        Text("3–30 lowercase letters, numbers or underscores.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        labelled("Bio (optional)", text: $model.bio, axis: .vertical)
                        labelled("City (optional)", text: $model.city)
                        labelled("Region (optional)", text: $model.region)
                        labelled("Country code (optional, e.g. GB)", text: $model.countryCode)
                            .textInputAutocapitalization(.characters)
                        labelled("Timezone", text: $model.timezone)

                        Text("Preferred facility").font(.headline)
                        Text("Optional. Search for a gym, studio or club you train at.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        HStack {
                            labelled("Search facilities", text: $model.venueQuery)
                            Button("Search") { Task { await model.searchVenues() } }
                                .buttonStyle(.bordered)
                        }
                        ForEach(model.venueResults) { venue in
                            Button(
                                [venue.name, venue.city].compactMap { $0 }.joined(separator: " · ")
                            ) {
                                model.selectedVenue = venue
                                model.venueResults = []
                            }
                            .font(.footnote)
                        }
                        if let venue = model.selectedVenue {
                            HStack {
                                Text("Selected: \(venue.name)").font(.footnote)
                                Button("Clear") { model.selectedVenue = nil }
                                    .font(.footnote)
                            }
                        }

                        Text("What do you train?").font(.title3.bold()).padding(.top, 8)
                        Text("Optional. Choose any that apply. You can change these later.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        LazyVGrid(
                            columns: [GridItem(.adaptive(minimum: 130), spacing: 8)],
                            alignment: .leading,
                            spacing: 8
                        ) {
                            ForEach(model.activities) { activity in
                                Button {
                                    model.toggle(activity.id)
                                } label: {
                                    HStack {
                                        Text(activity.name).font(.caption)
                                        Spacer()
                                        if model.selected.contains(activity.id) {
                                            Image(systemName: "checkmark")
                                        }
                                    }
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 8)
                                    .background(
                                        model.selected.contains(activity.id)
                                            ? Color.accentColor.opacity(0.2)
                                            : Color.secondary.opacity(0.1)
                                    )
                                    .clipShape(Capsule())
                                }
                                .buttonStyle(.plain)
                            }
                        }

                        Text("Training preferences").font(.title3.bold()).padding(.top, 8)
                        Text("Optional. You can change these later.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        preferencePicker(
                            "Intensity",
                            selection: $model.preferences.intensity,
                            options: ["low", "moderate", "high", "any"]
                        )
                        preferencePicker(
                            "Group size",
                            selection: $model.preferences.groupSizePreference,
                            options: ["one_to_one", "small_group", "large_group", "any"]
                        )
                        preferencePicker(
                            "Social intent",
                            selection: $model.preferences.socialIntent,
                            options: ["train_only", "socialise", "both"]
                        )
                        preferencePicker(
                            "Frequency",
                            selection: $model.preferences.frequency,
                            options: ["occasionally", "weekly", "several_times_week", "daily"]
                        )
                        preferencePicker(
                            "Training partner",
                            selection: $model.preferences.partnerPreference,
                            options: ["regular", "occasional", "both"]
                        )
                        preferencePicker(
                            "Community",
                            selection: $model.preferences.communityPreference,
                            options: ["clubs", "crews", "both", "none"]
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

                        if let error = model.errorMessage {
                            Text(error).foregroundStyle(.red).font(.footnote)
                        }
                        Button(model.saving ? "Saving…" : "Continue") {
                            Task {
                                if await model.submit() {
                                    onComplete()
                                }
                            }
                        }
                        .buttonStyle(.borderedProminent)
                        .frame(maxWidth: .infinity)
                        .disabled(model.saving)
                        Button("Reload") {
                            Task { await model.load() }
                        }
                        .font(.footnote)
                        .disabled(model.saving)
                    }
                    .padding(24)
                    .frame(maxWidth: 560)
                    .frame(maxWidth: .infinity)
                }
            }
        }
        .task { await model.load() }
    }

    private func preferencePicker(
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

    private func labelled(
        _ title: String,
        text: Binding<String>,
        axis: Axis = .horizontal
    ) -> some View {
        TextField(title, text: text, axis: axis)
            .textFieldStyle(.roundedBorder)
    }
}

private extension String {
    var nilIfEmpty: String? {
        isEmpty ? nil : self
    }
}
