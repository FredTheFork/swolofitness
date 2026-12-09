import SwoloSession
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

    public var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                Picker("Section", selection: $model.section) {
                    Text("Discover").tag(0)
                    Text("My business").tag(1)
                    Text("Bookings").tag(2)
                    Text("Premium").tag(3)
                }
                .pickerStyle(.segmented)
                .padding(.horizontal)
                banner
                content
            }
            .navigationTitle("Trainers")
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

    @ViewBuilder
    private var banner: some View {
        if let text = model.error ?? model.notice {
            HStack(alignment: .top) {
                Text(text)
                    .font(.footnote)
                    .foregroundStyle(model.error == nil ? Color.primary : Color.red)
                Spacer()
                Button("Dismiss") { model.dismissMessages() }
                    .font(.footnote)
            }
            .padding(.horizontal)
            .padding(.vertical, 4)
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
            LazyVStack(alignment: .leading, spacing: 10) {
                Text(
                    "Only professionals with a current staff-verified application appear here. " +
                        "Unverified qualifications stay clearly marked as self-reported."
                )
                .font(.footnote)
                .foregroundStyle(.secondary)

                HStack {
                    TextField("Search name or speciality", text: $model.searchText)
                        .textFieldStyle(.roundedBorder)
                        .onSubmit { Task { await model.search() } }
                    Button("Search") { Task { await model.search() } }
                        .buttonStyle(.borderedProminent)
                }

                HStack {
                    Menu {
                        Button("Any activity") { model.activityID = nil }
                        ForEach(model.activities.prefix(80)) { activity in
                            Button(activity.name) { model.activityID = activity.id }
                        }
                    } label: {
                        Label(
                            model.activities.first { $0.id == model.activityID }?.name ?? "Activity",
                            systemImage: "figure.run"
                        )
                    }
                    .buttonStyle(.bordered)
                    Spacer()
                    Toggle("Beginner suitable", isOn: $model.beginnerOnly)
                        .toggleStyle(.switch)
                        .font(.footnote)
                        .onChange(of: model.beginnerOnly) { _, _ in
                            Task { await model.search() }
                        }
                }

                if model.loading && model.trainers.isEmpty {
                    ProgressView().frame(maxWidth: .infinity).padding()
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
                    Text("No verified trainers match these filters yet.")
                        .foregroundStyle(.secondary)
                        .padding(.vertical)
                }
                if model.hasMore {
                    Button("Load more") { Task { await model.search(loadMore: true) } }
                        .frame(maxWidth: .infinity)
                }
            }
            .padding()
        }
    }
}

private struct TrainerCardView: View {
    let trainer: TrainerProfile

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(trainer.professionalName).font(.headline)
                Spacer()
                VerificationBadge(trainer: trainer)
            }
            if let headline = trainer.headline {
                Text(headline).font(.subheadline)
            }
            let place = [trainer.operatingCity, trainer.operatingCountryCode]
                .compactMap { $0 }
                .joined(separator: ", ")
            if !place.isEmpty {
                Text(place).font(.caption).foregroundStyle(.secondary)
            }
            Text(
                [
                    trainer.experienceYears.map { "\($0) years" },
                    trainer.reviews.count > 0 ? "\(trainer.reviews.count) reviews" : nil
                ]
                .compactMap { $0 }
                .joined(separator: " · ")
            )
            .font(.caption)
            .foregroundStyle(.secondary)
            HStack {
                ForEach(trainer.specialities.prefix(4)) { activity in
                    Text(activity.name)
                        .font(.caption2)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(.quaternary, in: Capsule())
                }
            }
            Text("View profile, sessions and prices")
                .font(.footnote)
                .foregroundStyle(.tint)
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 14))
    }
}

private struct VerificationBadge: View {
    let trainer: TrainerProfile

    var body: some View {
        Text(
            trainer.verified
                ? "Verified"
                : trainer.verificationExpired ? "Verification expired" : "Unverified"
        )
        .font(.caption.bold())
        .foregroundStyle(trainer.verified ? Color.green : Color.red)
    }
}

private struct TrainerDetailView: View {
    @ObservedObject var model: TrainersModel
    let trainer: TrainerProfile

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Button("← Back to trainers") { model.closeTrainer() }
                HStack {
                    Text(trainer.professionalName).font(.title2.bold())
                    Spacer()
                    VerificationBadge(trainer: trainer)
                }
                if let headline = trainer.headline {
                    Text(headline).font(.headline)
                }
                if let businessName = trainer.businessName {
                    Text(businessName).font(.subheadline).fontWeight(.semibold)
                }
                if let bio = trainer.bio {
                    Text(bio)
                }
                if !trainer.operatingAreas.isEmpty {
                    Text("Operating areas: \(trainer.operatingAreas.joined(separator: ", "))")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                if !trainer.verified {
                    Text(
                        "This professional is not currently staff-verified. Booking stays disabled " +
                            "until an administrator approves a current verification."
                    )
                    .font(.footnote)
                    .foregroundStyle(.red)
                }

                if !trainer.qualifications.isEmpty {
                    Text("Qualifications").font(.headline)
                    ForEach(trainer.qualifications) { qualification in
                        Text("\(qualification.title) · \(qualification.issuer) · \(qualification.status)")
                            .font(.footnote)
                    }
                }

                Text("Services and prices").font(.headline)
                ForEach(trainer.services) { service in
                    Button {
                        Task { await model.selectService(service) }
                    } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Text(service.title).font(.subheadline.bold())
                                Spacer()
                                Text(service.price?.label ?? "Free")
                            }
                            Text(
                                "\(service.kind.replacingOccurrences(of: "_", with: " ")) · " +
                                    "\(service.durationMinutes) min · \(service.capacity) places"
                            )
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        }
                        .padding()
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(
                            model.selectedServiceID == service.id
                                ? Color.accentColor.opacity(0.15)
                                : Color.secondary.opacity(0.08),
                            in: RoundedRectangle(cornerRadius: 12)
                        )
                    }
                    .buttonStyle(.plain)
                }

                if let service = trainer.services.first(where: { $0.id == model.selectedServiceID }),
                   service.kind == "one_to_one" {
                    Text("Available one-to-one slots").font(.headline)
                    Text("Computed from published availability, exceptions and confirmed bookings.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                    if model.slots.isEmpty {
                        Text("No bookable slots in the next 14 days.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                    ForEach(model.slots.prefix(30)) { slot in
                        HStack {
                            Text(formatInstant(slot.startsAt)).font(.subheadline)
                            Spacer()
                            Button("Request") {
                                Task { await model.book(slot: slot) }
                            }
                            .buttonStyle(.borderedProminent)
                            .disabled(!trainer.verified || model.busy != nil)
                        }
                        .padding(10)
                        .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 10))
                    }
                }

                if !trainer.upcomingSessions.isEmpty {
                    Text("Scheduled group sessions").font(.headline)
                    ForEach(trainer.upcomingSessions) { session in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(session.serviceTitle ?? "Session").font(.subheadline.bold())
                            Text(formatInstant(session.startsAt))
                            Text(
                                "\(session.spacesRemaining) of \(session.capacity) places left" +
                                    (session.price.map { " · \($0.label)" } ?? " · free")
                            )
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            Button(session.spacesRemaining > 0 ? "Book class" : "Full") {
                                Task { await model.book(session: session) }
                            }
                            .buttonStyle(.bordered)
                            .disabled(!trainer.verified || session.spacesRemaining <= 0 || model.busy != nil)
                        }
                        .padding()
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
                    }
                }

                if !model.reviews.isEmpty {
                    Text("Reviews from completed bookings").font(.headline)
                    ForEach(model.reviews) { review in
                        VStack(alignment: .leading, spacing: 2) {
                            Text("\(review.rating)/5").font(.subheadline.bold())
                            if let body = review.body {
                                Text(body).font(.footnote)
                            }
                        }
                    }
                }
            }
            .padding()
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
                TextField("Professional name", text: $name)
                TextField("Headline", text: $headline)
                TextField("Professional biography", text: $bio, axis: .vertical)
                    .lineLimit(3...6)
                TextField("Years of experience", text: $experience)
                    .keyboardType(.numberPad)
                HStack {
                    TextField("Country", text: $country)
                        .textInputAutocapitalization(.characters)
                        .onChange(of: country) { _, value in
                            country = String(value.uppercased().prefix(2))
                        }
                    TextField("Operating city", text: $city)
                }
                TextField("Business or trading name (optional)", text: $businessName)
                TextField("Business email (private, optional)", text: $businessEmail)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                TextField("Business phone (private, optional)", text: $businessPhone)
                    .keyboardType(.phonePad)
                TextField("Operating areas, comma separated (optional)", text: $operatingAreas)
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
                }
            }
            Section {
                Button(model.busy == "apply" ? "Submitting…" : "Submit application") {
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
            }
        }
    }
}

private struct BusinessView: View {
    @ObservedObject var model: TrainersModel
    let profile: TrainerProfile
    @State private var showService = false
    @State private var showAvailability = false
    @State private var showSession = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text(profile.professionalName).font(.title2.bold())
                    Spacer()
                    VerificationBadge(trainer: profile)
                }
                if let reason = profile.statusReason {
                    Text("Staff note: \(reason)").font(.footnote).foregroundStyle(.secondary)
                }
                Text(
                    "Verification is staff-controlled. Suspended, expired or revoked profiles cannot " +
                        "appear in discovery or accept new bookings."
                )
                .font(.footnote)
                .foregroundStyle(.secondary)

                HStack {
                    Button("Add service") { showService = true }
                        .buttonStyle(.bordered)
                    Button("Availability") { showAvailability = true }
                        .buttonStyle(.bordered)
                    Button("Schedule") { showSession = true }
                        .buttonStyle(.bordered)
                }
                .disabled(model.busy != nil)

                Text("Your services").font(.headline)
                ForEach(model.myServices) { service in
                    VStack(alignment: .leading, spacing: 3) {
                        Text(service.title).font(.subheadline.bold())
                        Text(
                            "\(service.kind.replacingOccurrences(of: "_", with: " ")) · " +
                                "\(service.price?.label ?? "Free") · \(service.durationMinutes) min"
                        )
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        Button("Remove from discovery") {
                            Task { await model.deactivateService(service.id) }
                        }
                        .font(.footnote)
                    }
                    .padding()
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
                }
                if model.myServices.isEmpty {
                    Text("Publish a service to take bookings.").font(.footnote).foregroundStyle(.secondary)
                }

                Text("Upcoming sessions").font(.headline)
                ForEach(model.mySessions) { session in
                    VStack(alignment: .leading) {
                        Text("\(session.serviceTitle ?? "Session") · \(formatInstant(session.startsAt))")
                        Text("\(session.booked)/\(session.capacity) booked")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                if model.mySessions.isEmpty {
                    Text("No scheduled sessions.").font(.footnote).foregroundStyle(.secondary)
                }
            }
            .padding()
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
                    TextField("Description", text: $details, axis: .vertical)
                        .lineLimit(2...5)
                    TextField("Minutes", text: $minutes).keyboardType(.numberPad)
                    TextField("Capacity", text: $capacity).keyboardType(.numberPad)
                    TextField("Price (blank = free)", text: $price).keyboardType(.decimalPad)
                }
                Section {
                    Button("Publish service") {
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
                }
            }
            .navigationTitle("New service")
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
                    TextField("Start HH:mm", text: $start)
                    TextField("End HH:mm", text: $end)
                }
                Section {
                    Button("Publish availability") {
                        Task {
                            await model.publishAvailability(start: start, end: end)
                            dismiss()
                        }
                    }
                    .disabled(model.busy != nil)
                }
            }
            .navigationTitle("Availability")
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
                    TextField("Capacity", text: $capacity).keyboardType(.numberPad)
                    Text("Times are entered in \(TimeZone.current.identifier) and stored in UTC.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                Section {
                    Button("Schedule session") {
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
                }
            }
            .navigationTitle("Schedule")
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
            LazyVStack(alignment: .leading, spacing: 10) {
                if model.clientBookings.isEmpty && model.trainerBookings.isEmpty {
                    Text("No bookings yet. Book a verified trainer's session or slot from Discover.")
                        .foregroundStyle(.secondary)
                    Button("Refresh") { Task { await model.loadBookings() } }
                }
                if !model.trainerBookings.isEmpty {
                    Text("People booking you").font(.headline)
                    ForEach(model.trainerBookings) { booking in
                        BookingCardView(model: model, booking: booking, isTrainer: true)
                    }
                }
                if !model.clientBookings.isEmpty {
                    Text("Your bookings").font(.headline)
                    ForEach(model.clientBookings) { booking in
                        BookingCardView(model: model, booking: booking, isTrainer: false)
                    }
                }
            }
            .padding()
        }
    }
}

private struct BookingCardView: View {
    @ObservedObject var model: TrainersModel
    let booking: TrainerBooking
    let isTrainer: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(
                isTrainer
                    ? booking.client?.displayName ?? "Client"
                    : booking.trainer?.displayName ?? "Trainer"
            )
            .font(.subheadline.bold())
            Text("\(formatInstant(booking.startsAt)) · \(booking.status.replacingOccurrences(of: "_", with: " "))")
            Text(
                "\(booking.serviceKind.replacingOccurrences(of: "_", with: " ")) · \(booking.price.label)"
            )
            .font(.caption)
            .foregroundStyle(.secondary)
            if let position = booking.waitlistPosition {
                Text("Waitlist position \(position)").font(.caption)
            }
            HStack {
                if isTrainer && booking.status == "pending" {
                    Button("Accept") { Task { await model.accept(booking) } }
                        .buttonStyle(.borderedProminent)
                    Button("Decline") { Task { await model.decline(booking) } }
                        .buttonStyle(.bordered)
                }
                if ["pending", "confirmed", "waitlisted"].contains(booking.status) {
                    Button("Cancel") { Task { await model.cancel(booking) } }
                        .buttonStyle(.bordered)
                }
                if isTrainer && booking.status == "confirmed" {
                    Button("Completed") {
                        Task { await model.markAttendance(booking, status: "completed") }
                    }
                    .buttonStyle(.bordered)
                    Button("No-show") {
                        Task { await model.markAttendance(booking, status: "no_show") }
                    }
                    .buttonStyle(.bordered)
                }
                if booking.sessionId == nil && ["pending", "confirmed"].contains(booking.status) {
                    Button("Move +1 day") { Task { await model.reschedule(booking) } }
                        .buttonStyle(.bordered)
                }
                if !isTrainer && booking.status == "completed" {
                    Button("Leave 5★ review") { Task { await model.review(booking, rating: 5) } }
                        .buttonStyle(.bordered)
                }
            }
            .font(.footnote)
            .disabled(model.busy != nil)
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
    }
}

private struct PremiumView: View {
    @ObservedObject var model: TrainersModel

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Text("Membership & earnings").font(.title2.bold())
                Text(
                    "Entitlements activate only after the server verifies a provider or store transaction. " +
                        "Store billing remains unavailable until app-store approval and server verification " +
                        "credentials are configured; the app never confirms a purchase itself."
                )
                .font(.footnote)
                .foregroundStyle(.secondary)

                GroupBox("Subscription") {
                    VStack(alignment: .leading, spacing: 4) {
                        if let subscription = model.subscription?.subscription {
                            Text("\(subscription.productId) · \(subscription.state)")
                            if let end = subscription.currentPeriodEnd {
                                Text("Period ends \(formatInstant(end))").font(.footnote)
                            }
                            Button("Cancel at period end") {
                                Task { await model.cancelSubscription() }
                            }
                            .buttonStyle(.bordered)
                            .disabled(model.busy != nil)
                        } else {
                            Text("No active paid subscription.")
                        }
                        ForEach(model.subscription?.entitlements ?? []) { entitlement in
                            Text("\(entitlement.key) · active").font(.caption)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }

                Text("Payouts").font(.headline)
                if model.payouts.isEmpty {
                    Text(
                        "No payout runs yet. Trainer payouts require an approved connected account; " +
                            "gross, platform commission, net and provider references are recorded server-side."
                    )
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                }
                ForEach(model.payouts) { payout in
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\(payout.periodStart) → \(payout.periodEnd) · \(payout.state)")
                        Text("Gross \(payout.gross.label) · commission \(payout.commission.label)")
                            .font(.caption)
                        Text("Net \(payout.net.label)").font(.subheadline.bold())
                    }
                    .padding()
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
                }
            }
            .padding()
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
