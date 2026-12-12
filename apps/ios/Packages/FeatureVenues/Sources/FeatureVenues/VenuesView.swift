import MapKit
import SwoloSession
import SwiftUI
import SwoloUI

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
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 16) {
                    SwoloHeader("Venues", eyebrow: "\(model.venues.count) in view")

                    VenueMap(
                        venues: model.venues,
                        markers: model.markers,
                        camera: $camera,
                        select: { venue in Task { await model.open(venue) } },
                        selectMarker: { marker in Task { await model.open(id: marker.venueID) } }
                    )
                    .frame(height: 300)
                    .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous)
                            .stroke(SwoloPalette.hairline, lineWidth: 1)
                    )

                    FilterBar(model: model)

                    SwoloCard {
                        Toggle(
                            "Share my saved venues with matching",
                            isOn: Binding(
                                get: { model.sharesSavedVenues },
                                set: { value in Task { await model.setVenueSharing(value) } }
                            )
                        )
                        .font(SwoloType.headline)
                        .foregroundStyle(SwoloPalette.textPrimary)
                        .tint(SwoloPalette.accent)
                        .disabled(model.favouriteIDs.isEmpty)
                        Text("Off by default. When on, a saved venue can contribute a shared-venue reason in other members' recommendations; it never exposes a home address or live location.")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }

                    if let message = model.error ?? model.notice {
                        HStack(alignment: .top, spacing: 8) {
                            SwoloNotice(message, isError: model.error != nil)
                            Button("Dismiss") { model.dismissMessages() }
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textTertiary)
                        }
                    }

                    SwoloSectionHeader("Nearby")

                    if model.venues.isEmpty && !model.loading {
                        SwoloEmptyState(
                            "No venues here yet",
                            message: "No venues match these filters. Try manual search by town or postcode.",
                            systemImage: "mappin.slash"
                        )
                    }

                    ForEach(model.venues) { venue in
                        VenueRow(
                            venue: venue,
                            favourite: model.isFavourite(venue),
                            onOpen: { Task { await model.open(venue) } },
                            onFavourite: { Task { await model.toggleFavourite(venue) } }
                        )
                    }
                }
                .padding(.horizontal, SwoloMetrics.screenPadding)
                .padding(.top, 8)
            }
            .scrollDismissesKeyboard(.interactively)
            .background(SwoloCanvasBackground())
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .searchable(text: $model.query, prompt: "Town, postcode or venue")
            .onSubmit(of: .search) { Task { await model.search() } }
            .refreshable { await model.search() }
            .overlay {
                if model.loading { SwoloLoading() }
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
        .tint(SwoloPalette.accent)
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
                            .foregroundStyle(SwoloPalette.accent)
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
                            .foregroundStyle(marker.kind == "event" ? SwoloPalette.warning : SwoloPalette.paper)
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
        SwoloCard {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    Menu {
                        Button("All venue types") { model.selectedType = nil }
                        ForEach(VenuesModel.venueTypes, id: \.self) { type in
                            Button(type.replacingOccurrences(of: "_", with: " ").capitalized) {
                                model.selectedType = type
                            }
                        }
                    } label: {
                        SwoloChip(
                            model.selectedTypeLabel,
                            systemImage: "line.3.horizontal.decrease",
                            selected: model.selectedType != nil
                        )
                    }
                    Menu {
                        Button("Any activity") { model.selectedActivityID = nil }
                        ForEach(model.taxonomy) { activity in
                            Button(activity.name) { model.selectedActivityID = activity.id }
                        }
                    } label: {
                        SwoloChip(
                            model.selectedActivityName ?? "Any activity",
                            systemImage: "figure.run",
                            selected: model.selectedActivityID != nil
                        )
                    }
                    Menu {
                        Button("Relevance") { model.sort = "relevance" }
                        Button("Distance") { model.sort = "distance" }
                        Button("Name") { model.sort = "name" }
                    } label: {
                        SwoloChip("Sort: \(model.sort.capitalized)", systemImage: "arrow.up.arrow.down")
                    }
                    SwoloChip("Near me", systemImage: "location") {
                        Task { await model.useCurrentLocation() }
                    }
                }
            }
            if model.selectedType != nil || model.selectedActivityID != nil {
                HStack {
                    Text("Radius")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                    Slider(value: $model.radiusKm, in: 1...100, step: 1) {
                        Text("Search radius")
                    } onEditingChanged: { editing in
                        if !editing { Task { await model.search() } }
                    }
                    .tint(SwoloPalette.accent)
                    Text("\(Int(model.radiusKm)) km")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                        .monospacedDigit()
                }
            }
            SwoloPrimaryButton("Search", systemImage: "magnifyingglass") {
                Task { await model.search() }
            }
        }
    }
}

private struct VenueRow: View {
    let venue: Venue
    let favourite: Bool
    let onOpen: () -> Void
    let onFavourite: () -> Void

    var body: some View {
        SwoloCard {
            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 8) {
                    Text(venue.venueType.replacingOccurrences(of: "_", with: " ").capitalized)
                        .swoloEyebrow()
                    Text(venue.name)
                        .font(SwoloType.title)
                        .foregroundStyle(SwoloPalette.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                    Text([venue.addressLine1, venue.city, venue.postalCode].compactMap { $0 }.joined(separator: ", "))
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                    HStack(spacing: 8) {
                        if venue.verificationStatus == "verified" {
                            SwoloChip("Verified", systemImage: "checkmark.seal.fill", selected: true)
                        }
                        if let band = venue.distanceBand {
                            SwoloChip(band.replacingOccurrences(of: "_", with: " ").capitalized)
                        }
                    }
                }
                Spacer(minLength: 0)
                Button(action: onFavourite) {
                    Image(systemName: favourite ? "heart.fill" : "heart")
                        .swoloFont(16, weight: .semibold)
                        .foregroundStyle(favourite ? SwoloPalette.accent : SwoloPalette.textSecondary)
                        .frame(width: 44, height: 44)
                        .background(SwoloPalette.glass)
                        .clipShape(Circle())
                        .overlay(Circle().stroke(SwoloPalette.hairline, lineWidth: 1))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(favourite ? "Remove \(venue.name) from favourites" : "Save \(venue.name)")
            }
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
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    SwoloHeader(
                        venue.name,
                        eyebrow: venue.venueType.replacingOccurrences(of: "_", with: " ").capitalized
                    )

                    SwoloCard {
                        if venue.verificationStatus == "verified" {
                            SwoloChip("Verified venue", systemImage: "checkmark.seal.fill", selected: true)
                        } else {
                            Text("Verification: \(venue.verificationStatus)")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                        }
                        if let description = venue.description, !description.isEmpty {
                            Text(description)
                                .font(SwoloType.body)
                                .foregroundStyle(SwoloPalette.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }

                    SwoloSectionHeader("Contact")
                    SwoloCard {
                        if let address = venue.addressLine1 {
                            Text(address)
                                .font(SwoloType.body)
                                .foregroundStyle(SwoloPalette.textPrimary)
                        }
                        Text([venue.city, venue.region, venue.postalCode].compactMap { $0 }.joined(separator: ", "))
                            .font(SwoloType.body)
                            .foregroundStyle(SwoloPalette.textPrimary)
                        if let phone = venue.contactPhone, let url = URL(string: "tel:\(phone)") {
                            Link(phone, destination: url)
                                .font(SwoloType.callout)
                                .foregroundStyle(SwoloPalette.accent)
                        }
                        if let email = venue.contactEmail, let url = URL(string: "mailto:\(email)") {
                            Link(email, destination: url)
                                .font(SwoloType.callout)
                                .foregroundStyle(SwoloPalette.accent)
                        }
                        if let website = venue.websiteUrl, let url = URL(string: website) {
                            Link("Website", destination: url)
                                .font(SwoloType.callout)
                                .foregroundStyle(SwoloPalette.accent)
                        }
                        if let country = venue.countryCode {
                            Text(country)
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textTertiary)
                        }
                    }

                    if let activities = venue.activities, !activities.isEmpty {
                        SwoloSectionHeader("Activities")
                        SwoloCard {
                            ActivityChipFlow(names: activities.map(\.name))
                        }
                    }

                    if let clubs = venue.clubs, !clubs.isEmpty {
                        SwoloSectionHeader("Clubs here")
                        ForEach(clubs) { club in
                            SwoloCard {
                                Text(club.name)
                                    .font(SwoloType.headline)
                                    .foregroundStyle(SwoloPalette.textPrimary)
                                if let count = club.memberCount {
                                    Text("\(count) members")
                                        .font(SwoloType.caption)
                                        .foregroundStyle(SwoloPalette.textSecondary)
                                }
                            }
                        }
                    }

                    if let trainers = venue.trainers, !trainers.isEmpty {
                        SwoloSectionHeader("Trainers")
                        ForEach(Array(trainers.enumerated()), id: \.offset) { _, trainer in
                            SwoloCard {
                                Text(trainer.professionalName)
                                    .font(SwoloType.headline)
                                    .foregroundStyle(SwoloPalette.textPrimary)
                                if let name = trainer.profile?.displayName {
                                    Text(name)
                                        .font(SwoloType.caption)
                                        .foregroundStyle(SwoloPalette.textSecondary)
                                }
                            }
                        }
                    }

                    if let events = venue.upcomingEvents, !events.isEmpty {
                        SwoloSectionHeader("Upcoming activities")
                        ForEach(events) { event in
                            SwoloCard {
                                Text(event.title)
                                    .font(SwoloType.headline)
                                    .foregroundStyle(SwoloPalette.textPrimary)
                                Text(event.startsAt)
                                    .font(SwoloType.caption)
                                    .foregroundStyle(SwoloPalette.textSecondary)
                            }
                        }
                    }

                    if let announcements = venue.announcements, !announcements.isEmpty {
                        SwoloSectionHeader("Announcements")
                        ForEach(announcements) { announcement in
                            SwoloCard {
                                Text(announcement.title)
                                    .font(SwoloType.headline)
                                    .foregroundStyle(SwoloPalette.textPrimary)
                                Text(announcement.body)
                                    .font(SwoloType.caption)
                                    .foregroundStyle(SwoloPalette.textSecondary)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                        }
                    }

                    if let community = venue.community {
                        SwoloSectionHeader("Community")
                        SwoloCard {
                            Text("\(community.activeCheckinCount ?? 0) public check-ins")
                                .font(SwoloType.headline)
                                .foregroundStyle(SwoloPalette.textPrimary)
                            Text("Only check-ins shared publicly by their owner appear here.")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }

                    SwoloCard {
                        SwoloPrimaryButton(
                            model.isFavourite(venue) ? "Remove from favourites" : "Save venue"
                        ) {
                            Task { await model.toggleFavourite(venue) }
                        }
                        SwoloSecondaryButton("This venue is my business") { showClaim = true }
                        if venue.viewerCanManage == true {
                            SwoloSecondaryButton("Publish announcement") { showAnnouncement = true }
                        }
                        Button("Report incorrect information") { showReport = true }
                            .font(SwoloType.callout)
                            .foregroundStyle(SwoloPalette.danger)
                            .frame(maxWidth: .infinity)
                            .padding(.top, 4)
                        Text("Public check-ins only appear when the member consents. Precise member coordinates are never shown.")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textTertiary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .padding(.horizontal, SwoloMetrics.screenPadding)
                .padding(.top, 8)
                .padding(.bottom, 32)
            }
            .background(SwoloCanvasBackground())
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") {
                        model.closeDetail()
                        dismiss()
                    }
                    .foregroundStyle(SwoloPalette.textSecondary)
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
        .tint(SwoloPalette.accent)
    }
}

/// Simple wrapped chip row for read-only activity names.
private struct ActivityChipFlow: View {
    let names: [String]

    var body: some View {
        FlowLayout(spacing: 8) {
            ForEach(names, id: \.self) { name in
                SwoloChip(name)
            }
        }
    }
}

/// Minimal wrapping layout so chips flow onto as many rows as they need.
private struct FlowLayout: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        var rowWidth: CGFloat = 0
        var rowHeight: CGFloat = 0
        var totalHeight: CGFloat = 0
        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if rowWidth > 0 && rowWidth + spacing + size.width > width {
                totalHeight += rowHeight + spacing
                rowWidth = size.width
                rowHeight = size.height
            } else {
                rowWidth += rowWidth > 0 ? spacing + size.width : size.width
                rowHeight = max(rowHeight, size.height)
            }
        }
        return CGSize(width: width == .infinity ? rowWidth : width, height: totalHeight + rowHeight)
    }

    func placeSubviews(
        in bounds: CGRect,
        proposal: ProposedViewSize,
        subviews: Subviews,
        cache: inout ()
    ) {
        var x = bounds.minX
        var y = bounds.minY
        var rowHeight: CGFloat = 0
        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if x > bounds.minX && x + size.width > bounds.maxX {
                x = bounds.minX
                y += rowHeight + spacing
                rowHeight = 0
            }
            subview.place(
                at: CGPoint(x: x, y: y),
                anchor: .topLeading,
                proposal: ProposedViewSize(size)
            )
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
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
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    SwoloHeader("New announcement", eyebrow: venue.name)
                    TextField("Announcement title", text: $title)
                        .textFieldStyle(SwoloFieldStyle())
                    TextEditor(text: $message)
                        .font(SwoloType.body)
                        .foregroundStyle(SwoloPalette.textPrimary)
                        .scrollContentBackground(.hidden)
                        .frame(minHeight: 140)
                        .padding(12)
                        .background(SwoloPalette.inkRaised)
                        .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                                .stroke(SwoloPalette.hairline, lineWidth: 1)
                        )
                    SwoloNotice("Announcements must follow the community rules and are reviewed by the moderation filter.")
                }
                .padding(SwoloMetrics.screenPadding)
            }
            .background(SwoloCanvasBackground())
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(submitting ? "Publishing…" : "Publish") {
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
                    .foregroundStyle(SwoloPalette.accent)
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
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    SwoloHeader("Claim venue", eyebrow: venue.name)
                    TextField("Owner, manager or authorised representative", text: $relationship)
                        .textFieldStyle(SwoloFieldStyle())
                    TextEditor(text: $evidence)
                        .font(SwoloType.body)
                        .foregroundStyle(SwoloPalette.textPrimary)
                        .scrollContentBackground(.hidden)
                        .frame(minHeight: 120)
                        .padding(12)
                        .background(SwoloPalette.inkRaised)
                        .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                                .stroke(SwoloPalette.hairline, lineWidth: 1)
                        )
                    SwoloNotice("Describe proof such as a business email domain, listing access or registration details.")
                }
                .padding(SwoloMetrics.screenPadding)
            }
            .background(SwoloCanvasBackground())
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(submitting ? "Submitting…" : "Submit") {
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
                    .foregroundStyle(SwoloPalette.accent)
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
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    SwoloHeader("Report venue", eyebrow: venue.name)
                    SwoloCard {
                        Menu {
                            ForEach(reasons, id: \.self) { option in
                                Button(option.replacingOccurrences(of: "_", with: " ").capitalized) {
                                    reason = option
                                }
                            }
                        } label: {
                            SwoloChip(
                                reason.replacingOccurrences(of: "_", with: " ").capitalized,
                                systemImage: "exclamationmark.bubble",
                                selected: true
                            )
                        }
                    }
                    TextField("What is wrong? (optional)", text: $detail, axis: .vertical)
                        .textFieldStyle(.plain)
                        .font(SwoloType.body)
                        .foregroundStyle(SwoloPalette.textPrimary)
                        .lineLimit(3...6)
                        .padding(16)
                        .background(SwoloPalette.inkRaised)
                        .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                                .stroke(SwoloPalette.hairline, lineWidth: 1)
                        )
                }
                .padding(SwoloMetrics.screenPadding)
            }
            .background(SwoloCanvasBackground())
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Report") {
                        Task {
                            if await model.report(venueID: venue.id, reason: reason, detail: detail) {
                                dismiss()
                            }
                        }
                    }
                    .foregroundStyle(SwoloPalette.danger)
                }
            }
        }
    }
}
