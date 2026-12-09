import MapKit
import SwoloSession
import SwiftUI

public struct VenuesView: View {
    @StateObject private var model: VenuesModel
    @State private var camera: MapCameraPosition = .automatic

    public init(baseURL: URL, session: SessionManager, clientVersion: String) {
        _model = StateObject(
            wrappedValue: VenuesModel(
                baseURL: baseURL,
                session: session,
                clientVersion: clientVersion
            )
        )
    }

    public var body: some View {
        NavigationStack {
            List {
                Section {
                    VenueMap(
                        venues: model.venues,
                        markers: model.markers,
                        camera: $camera,
                        select: { venue in Task { await model.open(venue) } },
                        selectMarker: { marker in Task { await model.open(id: marker.venueID) } }
                    )
                    .frame(height: 260)
                    .listRowInsets(EdgeInsets())
                }

                Section {
                    FilterBar(model: model)
                }

                Section {
                    Toggle(
                        "Share my saved venues with matching",
                        isOn: Binding(
                            get: { model.sharesSavedVenues },
                            set: { value in Task { await model.setVenueSharing(value) } }
                        )
                    )
                    .disabled(model.favouriteIDs.isEmpty)
                    Text("Off by default. When on, a saved venue can contribute a shared-venue reason in other members' recommendations; it never exposes a home address or live location.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }

                if let message = model.error ?? model.notice {
                    Section {
                        HStack(alignment: .top) {
                            Text(message)
                                .font(.footnote)
                                .foregroundStyle(model.error == nil ? Color.primary : Color.red)
                            Spacer()
                            Button("Dismiss") { model.dismissMessages() }
                                .font(.footnote)
                        }
                    }
                }

                Section {
                    if model.venues.isEmpty && !model.loading {
                        Text("No venues match these filters. Try manual search by town or postcode.")
                            .foregroundStyle(.secondary)
                    }
                    ForEach(model.venues) { venue in
                        VenueRow(
                            venue: venue,
                            favourite: model.isFavourite(venue),
                            onOpen: { Task { await model.open(venue) } },
                            onFavourite: { Task { await model.toggleFavourite(venue) } }
                        )
                    }
                } header: {
                    Text("\(model.venues.count) venues")
                }
            }
            .navigationTitle("Venues")
            .searchable(text: $model.query, prompt: "Town, postcode or venue")
            .onSubmit(of: .search) { Task { await model.search() } }
            .refreshable { await model.search() }
            .overlay {
                if model.loading { ProgressView() }
            }
            .task { await model.load() }
            .sheet(
                item: Binding(
                    get: { model.selected },
                    set: { value in if value == nil { model.closeDetail() } }
                )
            ) { venue in
                VenueDetailView(venue: venue, model: model)
            }
        }
    }
}

private struct VenueMap: View {
    let venues: [Venue]
    let markers: [VenueMapMarker]
    @Binding var camera: MapCameraPosition
    let select: (Venue) -> Void
    let selectMarker: (VenueMapMarker) -> Void

    var body: some View {
        Map(position: $camera) {
            UserAnnotation()
            ForEach(venues) { venue in
                Annotation(
                    venue.name,
                    coordinate: CLLocationCoordinate2D(
                        latitude: venue.latitude,
                        longitude: venue.longitude
                    )
                ) {
                    Button {
                        select(venue)
                    } label: {
                        Image(systemName: "mappin.circle.fill")
                            .font(.title)
                            .foregroundStyle(.red)
                    }
                    .accessibilityLabel("Open \(venue.name)")
                }
            }
            ForEach(markers) { marker in
                Annotation(
                    marker.name,
                    coordinate: CLLocationCoordinate2D(
                        latitude: marker.latitude,
                        longitude: marker.longitude
                    )
                ) {
                    Button {
                        selectMarker(marker)
                    } label: {
                        Image(systemName: marker.kind == "event" ? "calendar.circle.fill" : "person.3.circle.fill")
                            .font(.title3)
                            .foregroundStyle(marker.kind == "event" ? .orange : .green)
                    }
                    .accessibilityLabel("Open \(marker.name) at \(marker.venueName)")
                }
            }
        }
        .mapControls {
            MapUserLocationButton()
            MapCompass()
        }
    }
}

private struct FilterBar: View {
    @ObservedObject var model: VenuesModel

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    Menu(model.selectedTypeLabel) {
                        Button("All venue types") { model.selectedType = nil }
                        ForEach(VenuesModel.venueTypes, id: \.self) { type in
                            Button(type.replacingOccurrences(of: "_", with: " ").capitalized) {
                                model.selectedType = type
                            }
                        }
                    }
                    Menu(model.selectedActivityName ?? "Any activity") {
                        Button("Any activity") { model.selectedActivityID = nil }
                        ForEach(model.taxonomy) { activity in
                            Button(activity.name) { model.selectedActivityID = activity.id }
                        }
                    }
                    Menu("Sort: \(model.sort.capitalized)") {
                        Button("Relevance") { model.sort = "relevance" }
                        Button("Distance") { model.sort = "distance" }
                        Button("Name") { model.sort = "name" }
                    }
                    Button {
                        Task { await model.useCurrentLocation() }
                    } label: {
                        Label("Near me", systemImage: "location")
                    }
                    Button("Search") { Task { await model.search() } }
                        .buttonStyle(.borderedProminent)
                }
            }
            if model.selectedType != nil || model.selectedActivityID != nil {
                Text("Radius: \(Int(model.radiusKm)) km")
                    .font(.caption)
                Slider(value: $model.radiusKm, in: 1...100, step: 1) {
                    Text("Search radius")
                } onEditingChanged: { editing in
                    if !editing { Task { await model.search() } }
                }
            }
        }
        .font(.footnote)
    }
}

private struct VenueRow: View {
    let venue: Venue
    let favourite: Bool
    let onOpen: () -> Void
    let onFavourite: () -> Void

    var body: some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 4) {
                Text(venue.name).font(.headline)
                Text(venue.venueType.replacingOccurrences(of: "_", with: " ").capitalized)
                    .font(.caption)
                Text([venue.addressLine1, venue.city, venue.postalCode].compactMap { $0 }.joined(separator: ", "))
                    .font(.caption)
                    .foregroundStyle(.secondary)
                HStack(spacing: 8) {
                    if venue.verificationStatus == "verified" {
                        Label("Verified", systemImage: "checkmark.seal.fill")
                    }
                    if let band = venue.distanceBand {
                        Text(band.replacingOccurrences(of: "_", with: " "))
                    }
                }
                .font(.caption2)
                .foregroundStyle(.secondary)
            }
            Spacer()
            Button(action: onFavourite) {
                Image(systemName: favourite ? "heart.fill" : "heart")
            }
            .buttonStyle(.borderless)
        }
        .contentShape(Rectangle())
        .onTapGesture(perform: onOpen)
    }
}

private struct VenueDetailView: View {
    let venue: Venue
    @ObservedObject var model: VenuesModel
    @Environment(\.dismiss) private var dismiss
    @State private var showClaim = false
    @State private var showReport = false
    @State private var showAnnouncement = false

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Text(venue.name).font(.title2.bold())
                    Text(venue.venueType.replacingOccurrences(of: "_", with: " ").capitalized)
                    if venue.verificationStatus == "verified" {
                        Label("Verified venue", systemImage: "checkmark.seal.fill")
                            .foregroundStyle(.green)
                    } else {
                        Text("Verification: \(venue.verificationStatus)")
                            .foregroundStyle(.secondary)
                    }
                    if let description = venue.description, !description.isEmpty {
                        Text(description)
                    }
                }

                Section("Contact") {
                    if let address = venue.addressLine1 { Text(address) }
                    Text([venue.city, venue.region, venue.postalCode].compactMap { $0 }.joined(separator: ", "))
                    if let phone = venue.contactPhone, let url = URL(string: "tel:\(phone)") {
                        Link(phone, destination: url)
                    }
                    if let email = venue.contactEmail, let url = URL(string: "mailto:\(email)") {
                        Link(email, destination: url)
                    }
                    if let website = venue.websiteUrl, let url = URL(string: website) {
                        Link("Website", destination: url)
                    }
                    if let country = venue.countryCode {
                        Text(country).foregroundStyle(.secondary)
                    }
                }

                if let activities = venue.activities, !activities.isEmpty {
                    Section("Activities") {
                        ForEach(activities) { Text($0.name) }
                    }
                }

                if let clubs = venue.clubs, !clubs.isEmpty {
                    Section("Clubs here") {
                        ForEach(clubs) { club in
                            VStack(alignment: .leading) {
                                Text(club.name)
                                if let count = club.memberCount {
                                    Text("\(count) members").font(.caption).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                }

                if let trainers = venue.trainers, !trainers.isEmpty {
                    Section("Trainers") {
                        ForEach(Array(trainers.enumerated()), id: \.offset) { _, trainer in
                            VStack(alignment: .leading) {
                                Text(trainer.professionalName)
                                if let name = trainer.profile?.displayName {
                                    Text(name).font(.caption).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                }

                if let events = venue.upcomingEvents, !events.isEmpty {
                    Section("Upcoming activities") {
                        ForEach(events) { event in
                            VStack(alignment: .leading) {
                                Text(event.title)
                                Text(event.startsAt).font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                }

                if let announcements = venue.announcements, !announcements.isEmpty {
                    Section("Announcements") {
                        ForEach(announcements) { announcement in
                            VStack(alignment: .leading) {
                                Text(announcement.title).font(.headline)
                                Text(announcement.body).font(.footnote)
                            }
                        }
                    }
                }

                if let community = venue.community {
                    Section("Community") {
                        Text("\(community.activeCheckinCount ?? 0) public check-ins")
                            .font(.footnote)
                        Text("Only check-ins shared publicly by their owner appear here.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }

                Section {
                    Button(model.isFavourite(venue) ? "Remove from favourites" : "Save venue") {
                        Task { await model.toggleFavourite(venue) }
                    }
                    Button("This venue is my business") { showClaim = true }
                    if venue.viewerCanManage == true {
                        Button("Publish announcement") { showAnnouncement = true }
                    }
                    Button("Report incorrect information") { showReport = true }
                        .foregroundStyle(.red)
                } footer: {
                    Text("Public check-ins only appear when the member consents. Precise member coordinates are never shown.")
                }
            }
            .navigationTitle("Venue")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") {
                        model.closeDetail()
                        dismiss()
                    }
                }
            }
            .sheet(isPresented: $showClaim) {
                ClaimVenueSheet(venue: venue, model: model)
            }
            .sheet(isPresented: $showReport) {
                ReportVenueSheet(venue: venue, model: model)
            }
            .sheet(isPresented: $showAnnouncement) {
                AnnouncementSheet(venue: venue, model: model)
            }
        }
    }
}

private struct AnnouncementSheet: View {
    let venue: Venue
    @ObservedObject var model: VenuesModel
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var message = ""
    @State private var submitting = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Title") {
                    TextField("Announcement title", text: $title)
                }
                Section("Message") {
                    TextEditor(text: $message)
                        .frame(minHeight: 120)
                }
            }
            .navigationTitle("New announcement")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Publish") {
                        submitting = true
                        Task {
                            let ok = await model.announce(
                                venueID: venue.id,
                                title: title,
                                body: message
                            )
                            submitting = false
                            if ok { dismiss() }
                        }
                    }
                    .disabled(submitting || title.trimmingCharacters(in: .whitespaces).isEmpty || message.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
    }
}

private struct ClaimVenueSheet: View {
    let venue: Venue
    @ObservedObject var model: VenuesModel
    @Environment(\.dismiss) private var dismiss
    @State private var evidence = ""
    @State private var relationship = ""
    @State private var submitting = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Your relationship") {
                    TextField("Owner, manager or authorised representative", text: $relationship)
                }
                Section("Evidence") {
                    TextEditor(text: $evidence)
                        .frame(minHeight: 100)
                    Text("Describe proof such as a business email domain, listing access or registration details.")
                        .font(.caption)
                }
            }
            .navigationTitle("Claim venue")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Submit") {
                        submitting = true
                        Task {
                            let ok = await model.claim(
                                venueID: venue.id,
                                evidence: evidence,
                                relationship: relationship
                            )
                            submitting = false
                            if ok { dismiss() }
                        }
                    }
                    .disabled(submitting || evidence.count < 10 || relationship.isEmpty)
                }
            }
        }
    }
}

private struct ReportVenueSheet: View {
    let venue: Venue
    @ObservedObject var model: VenuesModel
    @Environment(\.dismiss) private var dismiss
    @State private var reason = "incorrect_details"
    @State private var detail = ""

    private let reasons = [
        "incorrect_details", "closed", "duplicate", "wrong_location", "other"
    ]

    var body: some View {
        NavigationStack {
            Form {
                Picker("Reason", selection: $reason) {
                    ForEach(reasons, id: \.self) {
                        Text($0.replacingOccurrences(of: "_", with: " ").capitalized)
                    }
                }
                TextField("What is wrong? (optional)", text: $detail, axis: .vertical)
            }
            .navigationTitle("Report venue")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Report") {
                        Task {
                            if await model.report(venueID: venue.id, reason: reason, detail: detail) {
                                dismiss()
                            }
                        }
                    }
                }
            }
        }
    }
}
