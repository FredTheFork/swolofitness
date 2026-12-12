import SwiftUI
import SwoloUI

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
                ZStack {
                    SwoloPalette.ink.ignoresSafeArea()
                    SwoloLoading()
                }
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        SwoloHeader("Set up your profile", eyebrow: "Welcome to SWOLO")
                        Text("Only a display name and username are required. Everything else can wait.")
                            .font(SwoloType.body)
                            .foregroundStyle(SwoloPalette.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                        aboutCard
                        locationCard
                        facilityCard
                        activitiesCard
                        preferencesCard
                        footer
                    }
                    .padding(.horizontal, SwoloMetrics.screenPadding)
                    .padding(.top, 10)
                    .frame(maxWidth: 560)
                    .frame(maxWidth: .infinity)
                }
                .swoloCanvas()
                .scrollDismissesKeyboard(.interactively)
            }
        }
        .task { await model.load() }
    }

    // MARK: - About you

    private var aboutCard: some View {
        SwoloCard {
            SwoloSectionHeader("About you")
            TextField("Display name", text: $model.displayName)
                .textFieldStyle(SwoloFieldStyle())
            TextField("Username", text: $model.username)
                .textFieldStyle(SwoloFieldStyle())
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            Text("3–30 lowercase letters, numbers or underscores.")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
            TextField("Bio (optional)", text: $model.bio, axis: .vertical)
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
        }
    }

    // MARK: - Location

    private var locationCard: some View {
        SwoloCard {
            SwoloSectionHeader("Where you train")
            HStack(spacing: 10) {
                TextField("City (optional)", text: $model.city)
                    .textFieldStyle(SwoloFieldStyle())
                TextField("Region (optional)", text: $model.region)
                    .textFieldStyle(SwoloFieldStyle())
            }
            HStack(spacing: 10) {
                TextField("Country code (optional, e.g. GB)", text: $model.countryCode)
                    .textFieldStyle(SwoloFieldStyle())
                    .textInputAutocapitalization(.characters)
                TextField("Timezone", text: $model.timezone)
                    .textFieldStyle(SwoloFieldStyle())
            }
        }
    }

    // MARK: - Facility

    private var facilityCard: some View {
        SwoloCard {
            SwoloSectionHeader("Preferred facility")
            Text("Optional. Search for a gym, studio or club you train at.")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
            TextField("Search facilities", text: $model.venueQuery)
                .textFieldStyle(SwoloFieldStyle())
            HStack {
                SwoloChip("Search", systemImage: "magnifyingglass") {
                    Task { await model.searchVenues() }
                }
                Spacer()
            }
            ForEach(model.venueResults) { venue in
                Button {
                    model.selectedVenue = venue
                    model.venueResults = []
                } label: {
                    HStack {
                        Text([venue.name, venue.city].compactMap { $0 }.joined(separator: " · "))
                            .font(SwoloType.callout)
                            .foregroundStyle(SwoloPalette.textPrimary)
                            .multilineTextAlignment(.leading)
                        Spacer(minLength: 8)
                        Image(systemName: "arrow.up.right")
                            .swoloFont(11, weight: .semibold)
                            .foregroundStyle(SwoloPalette.textTertiary)
                    }
                    .padding(.vertical, 6)
                }
                .buttonStyle(.plain)
            }
            if let venue = model.selectedVenue {
                HStack(spacing: 8) {
                    SwoloChip("Selected: \(venue.name)", systemImage: "checkmark", selected: true)
                    SwoloChip("Clear") { model.selectedVenue = nil }
                    Spacer(minLength: 0)
                }
            }
        }
    }

    // MARK: - Activities

    private var activitiesCard: some View {
        SwoloCard {
            SwoloSectionHeader("What do you train?")
            Text("Optional. Choose any that apply. You can change these later.")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
            LazyVGrid(
                columns: [GridItem(.adaptive(minimum: 130), spacing: 8)],
                alignment: .leading,
                spacing: 8
            ) {
                ForEach(model.activities) { activity in
                    SwoloChip(
                        activity.name,
                        selected: model.selected.contains(activity.id)
                    ) {
                        model.toggle(activity.id)
                    }
                }
            }
        }
    }

    // MARK: - Preferences

    private var preferencesCard: some View {
        SwoloCard {
            SwoloSectionHeader("Training preferences")
            Text("Optional. You can change these later.")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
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
            VStack(alignment: .leading, spacing: 6) {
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
            }
            .padding(.top, 2)
        }
    }

    // MARK: - Footer

    private var footer: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let error = model.errorMessage {
                SwoloNotice(error, isError: true)
            }
            SwoloPrimaryButton(
                model.saving ? "Saving…" : "Continue",
                systemImage: "arrow.right",
                busy: model.saving
            ) {
                Task {
                    if await model.submit() {
                        onComplete()
                    }
                }
            }
            .disabled(model.saving)
            Button("Reload") {
                Task { await model.load() }
            }
            .font(SwoloType.caption)
            .foregroundStyle(SwoloPalette.textTertiary)
            .disabled(model.saving)
        }
    }

    private func preferencePicker(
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
    }
}

private extension String {
    var nilIfEmpty: String? {
        isEmpty ? nil : self
    }
}
