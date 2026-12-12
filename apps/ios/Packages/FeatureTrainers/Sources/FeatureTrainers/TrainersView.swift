import PhotosUI
import SwoloSession
import SwoloUI
import SwiftUI

public struct TrainersView: View {
    @StateObject private var model: TrainersModel

    public init(baseURL: URL, session: SessionManager, clientVersion: String) {
        _model = StateObject(
            wrappedValue: TrainersModel(
                baseURL: baseURL,
                session: session,
                clientVersion: clientVersion
            )
        )
    }

    private let sections = ["Discover", "My business", "Bookings", "Premium"]

    public var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                VStack(alignment: .leading, spacing: 12) {
                    SwoloHeader("Trainers", eyebrow: "Coaching")
                    sectionPills
                    banner
                }
                .padding(.horizontal, SwoloMetrics.screenPadding)
                .padding(.top, 8)
                .padding(.bottom, 10)
                content
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .swoloCanvas()
            .navigationTitle("Trainers")
            .toolbar(.hidden, for: .navigationBar)
            .task { await model.load() }
            .onChange(of: model.section) { _, section in
                Task {
                    if section == 1 { await model.loadBusiness() }
                    if section == 2 { await model.loadBookings() }
                    if section == 3 { await model.loadSubscription() }
                }
            }
        }
    }

    private var sectionPills: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(Array(sections.enumerated()), id: \.offset) { index, title in
                    SwoloChip(title, selected: model.section == index) {
                        model.section = index
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var banner: some View {
        if let text = model.error ?? model.notice {
            HStack(alignment: .top, spacing: 10) {
                SwoloNotice(text, isError: model.error != nil)
                Button("Dismiss") { model.dismissMessages() }
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textTertiary)
            }
        }
    }

    @ViewBuilder
    private var content: some View {
        if let trainer = model.selectedTrainer {
            TrainerDetailView(model: model, trainer: trainer)
        } else {
            switch model.section {
            case 0: discovery
            case 1:
                if let profile = model.mine {
                    BusinessView(model: model, profile: profile)
                } else {
                    ApplicationView(model: model)
                }
            case 2: BookingsView(model: model)
            default: PremiumView(model: model)
            }
        }
    }

    private var discovery: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 14) {
                Text(
                    "Only professionals with a current staff-verified application appear here. " +
                        "Unverified qualifications stay clearly marked as self-reported."
                )
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)
                .fixedSize(horizontal: false, vertical: true)

                HStack(spacing: 10) {
                    TextField("Search name or speciality", text: $model.searchText)
                        .textFieldStyle(SwoloFieldStyle())
                        .onSubmit { Task { await model.search() } }
                    SwoloChip("Search", systemImage: "magnifyingglass", selected: true) {
                        Task { await model.search() }
                    }
                }

                HStack(spacing: 10) {
                    Menu {
                        Button("Any activity") { model.activityID = nil }
                        ForEach(model.activities.prefix(80)) { activity in
                            Button(activity.name) { model.activityID = activity.id }
                        }
                    } label: {
                        SwoloChip(
                            model.activities.first { $0.id == model.activityID }?.name ?? "Activity",
                            systemImage: "figure.run"
                        )
                    }
                    Spacer(minLength: 0)
                    Toggle("Beginner suitable", isOn: $model.beginnerOnly)
                        .toggleStyle(.switch)
                        .tint(SwoloPalette.accent)
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                        .onChange(of: model.beginnerOnly) { _, _ in
                            Task { await model.search() }
                        }
                }

                if model.loading && model.trainers.isEmpty {
                    SwoloLoading()
                }

                ForEach(model.trainers) { trainer in
                    Button {
                        Task { await model.openTrainer(trainer.username) }
                    } label: {
                        TrainerCardView(trainer: trainer)
                    }
                    .buttonStyle(.plain)
                }

                if model.trainers.isEmpty && !model.loading {
                    SwoloEmptyState(
                        "No verified trainers yet",
                        message: "No verified trainers match these filters yet.",
                        systemImage: "figure.strengthtraining.traditional"
                    )
                }
                if model.hasMore {
                    SwoloSecondaryButton("Load more") {
                        Task { await model.search(loadMore: true) }
                    }
                }
            }
            .padding(.horizontal, SwoloMetrics.screenPadding)
        }
    }
}

private struct TrainerCardView: View {
    let trainer: TrainerProfile

    var body: some View {
        SwoloCard {
            HStack(alignment: .top, spacing: 12) {
                SwoloAvatar(url: trainer.avatarUrl.flatMap(URL.init(string:)), size: 52)
                VStack(alignment: .leading, spacing: 3) {
                    Text(trainer.professionalName)
                        .font(SwoloType.title)
                        .foregroundStyle(SwoloPalette.textPrimary)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    if let headline = trainer.headline {
                        Text(headline)
                            .font(SwoloType.callout)
                            .foregroundStyle(SwoloPalette.textSecondary)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                Spacer(minLength: 4)
                VerificationBadge(trainer: trainer)
            }
            let place = [trainer.operatingCity, trainer.operatingCountryCode]
                .compactMap { $0 }
                .joined(separator: ", ")
            if !place.isEmpty {
                Text(place)
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textTertiary)
            }
            HStack(spacing: 20) {
                if let years = trainer.experienceYears {
                    SwoloStat(value: "\(years)", label: "Years")
                }
                if trainer.reviews.count > 0 {
                    SwoloStat(value: "\(trainer.reviews.count)", label: "Reviews")
                }
                Spacer(minLength: 0)
            }
            if !trainer.specialities.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(trainer.specialities.prefix(4)) { activity in
                            SwoloChip(activity.name)
                        }
                    }
                }
            }
            HStack(spacing: 8) {
                SwoloChip("View profile", systemImage: "arrow.right", selected: true)
                Spacer(minLength: 0)
            }
        }
    }
}

private struct VerificationBadge: View {
    let trainer: TrainerProfile

    private var label: String {
        trainer.verified
            ? "Verified"
            : trainer.verificationExpired ? "Verification expired" : "Unverified"
    }

    var body: some View {
        Text(label)
            .font(SwoloType.meta)
            .textCase(.uppercase)
            .tracking(0.8)
            .foregroundStyle(trainer.verified ? SwoloPalette.tan : SwoloPalette.danger)
            .padding(.horizontal, 8)
            .padding(.vertical, 5)
            .background(
                SwoloPalette.glass,
                in: RoundedRectangle(cornerRadius: SwoloRadius.chip, style: .continuous)
            )
            .overlay(
                RoundedRectangle(cornerRadius: SwoloRadius.chip, style: .continuous)
                    .stroke(SwoloPalette.hairlineStrong, lineWidth: 1)
            )
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .layoutPriority(1)
    }
}

private struct TrainerDetailView: View {
    @ObservedObject var model: TrainersModel
    let trainer: TrainerProfile

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                SwoloCard {
                    SwoloChip("Back to trainers", systemImage: "chevron.left") {
                        model.closeTrainer()
                    }
                    HStack(alignment: .center, spacing: 12) {
                        SwoloAvatar(url: trainer.avatarUrl.flatMap(URL.init(string:)), size: 56)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(trainer.professionalName)
                                .swoloDisplay(28)
                                .foregroundStyle(SwoloPalette.textPrimary)
                                .fixedSize(horizontal: false, vertical: true)
                            if let headline = trainer.headline {
                                Text(headline)
                                    .font(SwoloType.headline)
                                    .foregroundStyle(SwoloPalette.textPrimary)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                        }
                        Spacer(minLength: 0)
                    }
                    HStack(spacing: 8) {
                        VerificationBadge(trainer: trainer)
                        Spacer(minLength: 0)
                    }
                    if let businessName = trainer.businessName {
                        Text(businessName)
                            .font(SwoloType.callout)
                            .foregroundStyle(SwoloPalette.textSecondary)
                    }
                    if let bio = trainer.bio {
                        Text(bio)
                            .font(SwoloType.body)
                            .foregroundStyle(SwoloPalette.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if !trainer.operatingAreas.isEmpty {
                        Text("Operating areas: \(trainer.operatingAreas.joined(separator: ", "))")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textTertiary)
                    }
                    if !trainer.verified {
                        SwoloNotice(
                            "This professional is not currently staff-verified. Booking stays disabled until an administrator approves a current verification.",
                            isError: true
                        )
                    }
                }

                if !trainer.qualifications.isEmpty {
                    SwoloCard {
                        SwoloSectionHeader("Qualifications")
                        ForEach(trainer.qualifications) { qualification in
                            Text("\(qualification.title) · \(qualification.issuer) · \(qualification.status)")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                        }
                    }
                }

                SwoloCard {
                    SwoloSectionHeader("Services and prices")
                    ForEach(trainer.services) { service in
                        Button {
                            Task { await model.selectService(service) }
                        } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                HStack {
                                    Text(service.title)
                                        .font(SwoloType.headline)
                                        .foregroundStyle(SwoloPalette.textPrimary)
                                    Spacer(minLength: 8)
                                    Text(service.price?.label ?? "Free")
                                        .font(SwoloType.label)
                                        .foregroundStyle(SwoloPalette.textPrimary)
                                }
                                Text(
                                    "\(service.kind.replacingOccurrences(of: "_", with: " ")) · " +
                                        "\(service.durationMinutes) min · \(service.capacity) places"
                                )
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                            }
                            .padding(12)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(
                                model.selectedServiceID == service.id
                                    ? SwoloPalette.accent.opacity(0.16)
                                    : SwoloPalette.glass,
                                in: RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                            )
                            .overlay(
                                RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                                    .stroke(SwoloPalette.hairline, lineWidth: 1)
                            )
                        }
                        .buttonStyle(.plain)
                    }
                }

                if let service = trainer.services.first(where: { $0.id == model.selectedServiceID }),
                   service.kind == "one_to_one" {
                    SwoloCard {
                        SwoloSectionHeader("Available one-to-one slots")
                        Text("Computed from published availability, exceptions and confirmed bookings.")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textTertiary)
                        if model.slots.isEmpty {
                            Text("No bookable slots in the next 14 days.")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                        }
                        ForEach(model.slots.prefix(30)) { slot in
                            HStack(spacing: 10) {
                                Text(formatInstant(slot.startsAt))
                                    .font(SwoloType.callout)
                                    .foregroundStyle(SwoloPalette.textPrimary)
                                Spacer(minLength: 8)
                                SwoloChip("Request", systemImage: "calendar.badge.plus", selected: true) {
                                    Task { await model.book(slot: slot) }
                                }
                                .disabled(!trainer.verified || model.busy != nil)
                            }
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(
                                SwoloPalette.glass,
                                in: RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                            )
                        }
                    }
                }

                if !trainer.upcomingSessions.isEmpty {
                    SwoloCard {
                        SwoloSectionHeader("Scheduled group sessions")
                        ForEach(trainer.upcomingSessions) { session in
                            VStack(alignment: .leading, spacing: 4) {
                                Text(session.serviceTitle ?? "Session")
                                    .font(SwoloType.headline)
                                    .foregroundStyle(SwoloPalette.textPrimary)
                                Text(formatInstant(session.startsAt))
                                    .font(SwoloType.caption)
                                    .foregroundStyle(SwoloPalette.textSecondary)
                                Text(
                                    "\(session.spacesRemaining) of \(session.capacity) places left" +
                                        (session.price.map { " · \($0.label)" } ?? " · free")
                                )
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textTertiary)
                                SwoloChip(
                                    session.spacesRemaining > 0 ? "Book class" : "Full",
                                    selected: session.spacesRemaining > 0
                                ) {
                                    Task { await model.book(session: session) }
                                }
                                .disabled(!trainer.verified || session.spacesRemaining <= 0 || model.busy != nil)
                            }
                            .padding(12)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(
                                SwoloPalette.glass,
                                in: RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                            )
                        }
                    }
                }

                if !model.reviews.isEmpty {
                    SwoloCard {
                        SwoloSectionHeader("Reviews from completed bookings")
                        ForEach(model.reviews) { review in
                            VStack(alignment: .leading, spacing: 2) {
                                Text("\(review.rating)/5")
                                    .font(SwoloType.headline)
                                    .foregroundStyle(SwoloPalette.textPrimary)
                                if let body = review.body {
                                    Text(body)
                                        .font(SwoloType.caption)
                                        .foregroundStyle(SwoloPalette.textSecondary)
                                }
                            }
                        }
                    }
                }
            }
            .padding(.horizontal, SwoloMetrics.screenPadding)
        }
    }
}

private struct ApplicationView: View {
    @ObservedObject var model: TrainersModel
    @State private var name = ""
    @State private var headline = ""
    @State private var bio = ""
    @State private var experience = "1"
    @State private var country = "GB"
    @State private var city = ""
    @State private var businessName = ""
    @State private var businessEmail = ""
    @State private var businessPhone = ""
    @State private var operatingAreas = ""
    @State private var specialities: Set<String> = []

    var body: some View {
        Form {
            Section("Apply for professional status") {
                Text(
                    "Your profile starts unverified. Staff review qualifications and insurance " +
                        "before it appears in discovery. Only submit evidence you can support."
                )
                .font(.footnote)
                .foregroundStyle(SwoloPalette.textSecondary)
                TextField("Professional name", text: $name)
                    .textFieldStyle(SwoloFieldStyle())
                TextField("Headline", text: $headline)
                    .textFieldStyle(SwoloFieldStyle())
                TextField("Professional biography", text: $bio, axis: .vertical)
                    .lineLimit(3...6)
                    .textFieldStyle(SwoloFieldStyle())
                TextField("Years of experience", text: $experience)
                    .keyboardType(.numberPad)
                    .textFieldStyle(SwoloFieldStyle())
                HStack(spacing: 10) {
                    TextField("Country", text: $country)
                        .textInputAutocapitalization(.characters)
                        .textFieldStyle(SwoloFieldStyle())
                        .onChange(of: country) { _, value in
                            country = String(value.uppercased().prefix(2))
                        }
                    TextField("Operating city", text: $city)
                        .textFieldStyle(SwoloFieldStyle())
                }
            }
            Section("Business details (private, optional)") {
                TextField("Business or trading name (optional)", text: $businessName)
                    .textFieldStyle(SwoloFieldStyle())
                TextField("Business email (private, optional)", text: $businessEmail)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .textFieldStyle(SwoloFieldStyle())
                TextField("Business phone (private, optional)", text: $businessPhone)
                    .keyboardType(.phonePad)
                    .textFieldStyle(SwoloFieldStyle())
                TextField("Operating areas, comma separated (optional)", text: $operatingAreas)
                    .textFieldStyle(SwoloFieldStyle())
            }
            Section("Specialities") {
                ForEach(model.activities.prefix(30)) { activity in
                    Toggle(
                        activity.name,
                        isOn: Binding(
                            get: { specialities.contains(activity.id) },
                            set: { selected in
                                if selected { specialities.insert(activity.id) } else { specialities.remove(activity.id) }
                            }
                        )
                    )
                    .tint(SwoloPalette.accent)
                }
            }
            Section {
                SwoloPrimaryButton(model.busy == "apply" ? "Submitting…" : "Submit application") {
                    Task {
                        await model.apply(
                            name: name,
                            headline: headline,
                            bio: bio,
                            specialities: specialities,
                            experience: Int(experience) ?? 0,
                            country: country,
                            city: city,
                            businessName: businessName,
                            businessEmail: businessEmail,
                            businessPhone: businessPhone,
                            operatingAreas: operatingAreas
                        )
                    }
                }
                .disabled(
                    model.busy != nil || name.isEmpty || bio.isEmpty ||
                        specialities.isEmpty || country.count != 2
                )
                .listRowBackground(SwoloPalette.ink)
            }
        }
        .swoloPlainSurface()
        .tint(SwoloPalette.accent)
        .scrollDismissesKeyboard(.interactively)
    }
}

private struct BusinessView: View {
    @ObservedObject var model: TrainersModel
    let profile: TrainerProfile
    @State private var showService = false
    @State private var showAvailability = false
    @State private var showSession = false
    @State private var showQualification = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                SwoloCard {
                    HStack(alignment: .top, spacing: 10) {
                        Text(profile.professionalName)
                            .swoloDisplay(28)
                            .foregroundStyle(SwoloPalette.textPrimary)
                            .fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 6)
                        VerificationBadge(trainer: profile)
                    }
                    if let reason = profile.statusReason {
                        Text("Staff note: \(reason)")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                    }
                    Text(
                        "Verification is staff-controlled. Suspended, expired or revoked profiles cannot " +
                            "appear in discovery or accept new bookings."
                    )
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textTertiary)
                    .fixedSize(horizontal: false, vertical: true)
                }

                SwoloCard {
                    SwoloSectionHeader("Qualifications")
                    if profile.qualifications.isEmpty {
                        Text("No qualifications submitted yet.")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                    }
                    ForEach(profile.qualifications) { qualification in
                        Text(
                            "\(qualification.title) · \(qualification.issuer) · " +
                                "\(qualification.status.replacingOccurrences(of: "_", with: " "))"
                        )
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                    }
                    Text(
                        "A submitted qualification stays self-reported until a staff member " +
                            "checks the evidence."
                    )
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textTertiary)
                }

                HStack(spacing: 8) {
                    SwoloChip("Add service", systemImage: "plus") { showService = true }
                    SwoloChip("Qualification", systemImage: "doc.badge.plus") {
                        showQualification = true
                    }
                    SwoloChip("Availability", systemImage: "clock") { showAvailability = true }
                    SwoloChip("Schedule", systemImage: "calendar") { showSession = true }
                }
                .disabled(model.busy != nil)

                SwoloCard {
                    SwoloSectionHeader("Your services")
                    ForEach(model.myServices) { service in
                        VStack(alignment: .leading, spacing: 3) {
                            Text(service.title)
                                .font(SwoloType.headline)
                                .foregroundStyle(SwoloPalette.textPrimary)
                            Text(
                                "\(service.kind.replacingOccurrences(of: "_", with: " ")) · " +
                                    "\(service.price?.label ?? "Free") · \(service.durationMinutes) min"
                            )
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                            SwoloChip("Remove from discovery") {
                                Task { await model.deactivateService(service.id) }
                            }
                            .disabled(model.busy != nil)
                        }
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(
                            SwoloPalette.glass,
                            in: RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                        )
                    }
                    if model.myServices.isEmpty {
                        Text("Publish a service to take bookings.")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                    }
                }

                SwoloCard {
                    SwoloSectionHeader("Upcoming sessions")
                    ForEach(model.mySessions) { session in
                        VStack(alignment: .leading, spacing: 2) {
                            Text("\(session.serviceTitle ?? "Session") · \(formatInstant(session.startsAt))")
                                .font(SwoloType.callout)
                                .foregroundStyle(SwoloPalette.textPrimary)
                            Text("\(session.booked)/\(session.capacity) booked")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                        }
                    }
                    if model.mySessions.isEmpty {
                        Text("No scheduled sessions.")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                    }
                }
            }
            .padding(.horizontal, SwoloMetrics.screenPadding)
        }
        .sheet(isPresented: $showService) {
            ServiceFormView(model: model)
        }
        .sheet(isPresented: $showAvailability) {
            AvailabilityFormView(model: model)
        }
        .sheet(isPresented: $showSession) {
            SessionFormView(
                model: model,
                services: model.myServices.filter { $0.kind != "one_to_one" }
            )
        }
        .sheet(isPresented: $showQualification) {
            QualificationView(model: model)
        }
    }
}

private struct ServiceFormView: View {
    @ObservedObject var model: TrainersModel
    @Environment(\.dismiss) private var dismiss
    @State private var kind = "one_to_one"
    @State private var activityID = ""
    @State private var title = ""
    @State private var details = ""
    @State private var minutes = "60"
    @State private var capacity = "1"
    @State private var price = ""

    private let kinds = ["one_to_one", "class", "workshop", "small_group", "large_group"]

    var body: some View {
        NavigationStack {
            Form {
                Section("Type") {
                    Picker("Service kind", selection: $kind) {
                        ForEach(kinds, id: \.self) { option in
                            Text(option.replacingOccurrences(of: "_", with: " ")).tag(option)
                        }
                    }
                    .onChange(of: kind) { _, value in
                        if value != "one_to_one" { capacity = "12" }
                    }
                }
                Section("Activity") {
                    Picker("Activity", selection: $activityID) {
                        Text("Select").tag("")
                        ForEach(model.activities.prefix(60)) { activity in
                            Text(activity.name).tag(activity.id)
                        }
                    }
                }
                Section("Details") {
                    TextField("Title", text: $title)
                        .textFieldStyle(SwoloFieldStyle())
                    TextField("Description", text: $details, axis: .vertical)
                        .lineLimit(2...5)
                        .textFieldStyle(SwoloFieldStyle())
                    TextField("Minutes", text: $minutes)
                        .keyboardType(.numberPad)
                        .textFieldStyle(SwoloFieldStyle())
                    TextField("Capacity", text: $capacity)
                        .keyboardType(.numberPad)
                        .textFieldStyle(SwoloFieldStyle())
                    TextField("Price (blank = free)", text: $price)
                        .keyboardType(.decimalPad)
                        .textFieldStyle(SwoloFieldStyle())
                }
                Section {
                    SwoloPrimaryButton("Publish service") {
                        Task {
                            await model.createService(
                                kind: kind,
                                activityID: activityID,
                                title: title,
                                description: details,
                                minutes: Int(minutes) ?? 60,
                                capacity: Int(capacity) ?? 1,
                                price: price,
                                currency: "GBP"
                            )
                            dismiss()
                        }
                    }
                    .disabled(model.busy != nil || title.isEmpty || activityID.isEmpty)
                    .listRowBackground(SwoloPalette.ink)
                }
            }
            .swoloPlainSurface()
            .tint(SwoloPalette.accent)
            .navigationTitle("New service")
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
            }
        }
    }
}

private struct AvailabilityFormView: View {
    @ObservedObject var model: TrainersModel
    @Environment(\.dismiss) private var dismiss
    @State private var start = "09:00"
    @State private var end = "18:00"

    var body: some View {
        NavigationStack {
            Form {
                Section("Weekly availability") {
                    Text(
                        "Publishes the same local-time window every day in this device's timezone. " +
                            "The server rejects overlapping windows, expired dates and bookings outside them."
                    )
                    .font(.footnote)
                    .foregroundStyle(SwoloPalette.textSecondary)
                    TextField("Start HH:mm", text: $start)
                        .textFieldStyle(SwoloFieldStyle())
                    TextField("End HH:mm", text: $end)
                        .textFieldStyle(SwoloFieldStyle())
                }
                Section {
                    SwoloPrimaryButton("Publish availability") {
                        Task {
                            await model.publishAvailability(start: start, end: end)
                            dismiss()
                        }
                    }
                    .disabled(model.busy != nil)
                    .listRowBackground(SwoloPalette.ink)
                }
            }
            .swoloPlainSurface()
            .tint(SwoloPalette.accent)
            .navigationTitle("Availability")
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
            }
        }
    }
}

private struct SessionFormView: View {
    @ObservedObject var model: TrainersModel
    @Environment(\.dismiss) private var dismiss
    let services: [TrainerService]
    @State private var serviceID = ""
    @State private var date = Date().addingTimeInterval(86_400)
    @State private var capacity = "12"

    var body: some View {
        NavigationStack {
            Form {
                Section("Session") {
                    Picker("Service", selection: $serviceID) {
                        Text("Select").tag("")
                        ForEach(services) { service in
                            Text(service.title).tag(service.id)
                        }
                    }
                    DatePicker("Starts", selection: $date, in: Date()...)
                    TextField("Capacity", text: $capacity)
                        .keyboardType(.numberPad)
                        .textFieldStyle(SwoloFieldStyle())
                    Text("Times are entered in \(TimeZone.current.identifier) and stored in UTC.")
                        .font(.footnote)
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
                Section {
                    SwoloPrimaryButton("Schedule session") {
                        let formatter = DateFormatter()
                        formatter.locale = Locale(identifier: "en_US_POSIX")
                        formatter.timeZone = .current
                        formatter.dateFormat = "yyyy-MM-dd"
                        let clock = DateFormatter()
                        clock.locale = Locale(identifier: "en_US_POSIX")
                        clock.timeZone = .current
                        clock.dateFormat = "HH:mm"
                        Task {
                            await model.scheduleSession(
                                serviceID: serviceID,
                                date: formatter.string(from: date),
                                time: clock.string(from: date),
                                capacity: Int(capacity) ?? 12
                            )
                            dismiss()
                        }
                    }
                    .disabled(model.busy != nil || serviceID.isEmpty)
                    .listRowBackground(SwoloPalette.ink)
                }
            }
            .swoloPlainSurface()
            .tint(SwoloPalette.accent)
            .navigationTitle("Schedule")
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
            }
        }
    }
}

private struct BookingsView: View {
    @ObservedObject var model: TrainersModel

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 14) {
                if model.clientBookings.isEmpty && model.trainerBookings.isEmpty {
                    SwoloCard {
                        SwoloEmptyState(
                            "No bookings yet",
                            message: "Book a verified trainer's session or slot from Discover.",
                            systemImage: "calendar"
                        )
                        SwoloSecondaryButton("Refresh") { Task { await model.loadBookings() } }
                    }
                }
                if !model.trainerBookings.isEmpty {
                    SwoloSectionHeader("People booking you")
                    ForEach(model.trainerBookings) { booking in
                        BookingCardView(model: model, booking: booking, isTrainer: true)
                    }
                }
                if !model.clientBookings.isEmpty {
                    SwoloSectionHeader("Your bookings")
                    ForEach(model.clientBookings) { booking in
                        BookingCardView(model: model, booking: booking, isTrainer: false)
                    }
                }
            }
            .padding(.horizontal, SwoloMetrics.screenPadding)
        }
    }
}

private struct BookingCardView: View {
    @ObservedObject var model: TrainersModel
    let booking: TrainerBooking
    let isTrainer: Bool

    var body: some View {
        SwoloCard {
            Text(
                isTrainer
                    ? booking.client?.displayName ?? "Client"
                    : booking.trainer?.displayName ?? "Trainer"
            )
            .font(SwoloType.headline)
            .foregroundStyle(SwoloPalette.textPrimary)
            Text("\(formatInstant(booking.startsAt)) · \(booking.status.replacingOccurrences(of: "_", with: " "))")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)
            Text("\(booking.serviceKind.replacingOccurrences(of: "_", with: " ")) · \(booking.price.label)")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
            if let position = booking.waitlistPosition {
                Text("Waitlist position \(position)")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
            }
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    if isTrainer && booking.status == "pending" {
                        SwoloChip("Accept", systemImage: "checkmark", selected: true) {
                            Task { await model.accept(booking) }
                        }
                        SwoloChip("Decline") { Task { await model.decline(booking) } }
                    }
                    if !isTrainer && booking.status == "pending_payment" && booking.orderId != nil {
                        SwoloChip(
                            model.purchasingBookingID == booking.id ? "Paying…" : "Pay now",
                            systemImage: "creditcard",
                            selected: true
                        ) {
                            Task { await model.purchase(booking: booking) }
                        }
                    }
                    if ["pending", "confirmed", "waitlisted"].contains(booking.status) {
                        SwoloChip("Cancel") { Task { await model.cancel(booking) } }
                    }
                    if isTrainer && booking.status == "confirmed" {
                        SwoloChip("Completed", systemImage: "checkmark.seal") {
                            Task { await model.markAttendance(booking, status: "completed") }
                        }
                        SwoloChip("No-show") {
                            Task { await model.markAttendance(booking, status: "no_show") }
                        }
                    }
                    if booking.sessionId == nil && ["pending", "confirmed"].contains(booking.status) {
                        SwoloChip("Move +1 day", systemImage: "arrow.right") {
                            Task { await model.reschedule(booking) }
                        }
                    }
                    if !isTrainer && booking.status == "completed" {
                        SwoloChip("Leave 5★ review") {
                            Task { await model.review(booking, rating: 5) }
                        }
                    }
                }
            }
            .disabled(model.busy != nil)
        }
    }
}

private struct PremiumView: View {
    @ObservedObject var model: TrainersModel

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text("Membership & earnings")
                    .swoloDisplay(30)
                    .foregroundStyle(SwoloPalette.textPrimary)
                Text(
                    "Entitlements activate only after the server verifies a provider or store transaction. " +
                        "Store billing remains unavailable until app-store approval and server verification " +
                        "credentials are configured; the app never confirms a purchase itself."
                )
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)
                .fixedSize(horizontal: false, vertical: true)

                SwoloCard {
                    SwoloSectionHeader("Subscription")
                    if let subscription = model.subscription?.subscription {
                        Text("\(subscription.productId) · \(subscription.state)")
                            .font(SwoloType.callout)
                            .foregroundStyle(SwoloPalette.textPrimary)
                        if let end = subscription.currentPeriodEnd {
                            Text("Period ends \(formatInstant(end))")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                        }
                        SwoloChip("Cancel at period end") {
                            Task { await model.cancelSubscription() }
                        }
                        .disabled(model.busy != nil)
                    } else {
                        Text("No active paid subscription.")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                    }
                    ForEach(model.subscription?.entitlements ?? []) { entitlement in
                        Text("\(entitlement.key) · active")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textTertiary)
                    }
                }

                SwoloSectionHeader("Payouts")
                if model.payouts.isEmpty {
                    SwoloCard {
                        Text(
                            "No payout runs yet. Trainer payouts require an approved connected account; " +
                                "gross, platform commission, net and provider references are recorded server-side."
                        )
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                    }
                }
                ForEach(model.payouts) { payout in
                    SwoloCard {
                        Text("\(payout.periodStart) → \(payout.periodEnd) · \(payout.state)")
                            .font(SwoloType.callout)
                            .foregroundStyle(SwoloPalette.textPrimary)
                        Text("Gross \(payout.gross.label) · commission \(payout.commission.label)")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                        Text("Net \(payout.net.label)")
                            .font(SwoloType.headline)
                            .foregroundStyle(SwoloPalette.textPrimary)
                    }
                }
            }
            .padding(.horizontal, SwoloMetrics.screenPadding)
        }
    }
}

private func formatInstant(_ value: String) -> String {
    let parser = ISO8601DateFormatter()
    guard let date = parser.date(from: value) else { return value }
    let formatter = DateFormatter()
    formatter.dateStyle = .medium
    formatter.timeStyle = .short
    return formatter.string(from: date)
}
