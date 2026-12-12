import SwoloSession
import SwoloUI
import SwiftUI

@MainActor
public struct CheckInView: View {
    @StateObject private var store: CheckInStore
    @StateObject private var location = ForegroundLocation()
    @State private var selectedVenue: CheckInVenue?
    @State private var visibility = "followers"
    @State private var duration = 120
    @State private var note = ""
    @State private var useLocation = true
    @State private var statusKind = "training_now"
    @State private var statusAudience = "followers"
    @State private var statusTTL = 90
    @State private var statusNote = ""
    @State private var showStatus = false

    public init(baseURL: URL, session: SessionManager, clientVersion: String) {
        _store = StateObject(wrappedValue: CheckInStore(
            baseURL: baseURL,
            session: session,
            clientVersion: clientVersion
        ))
    }

    private let audiences: [(value: String, label: String)] = [
        ("private", "Only me"),
        ("connections", "Connections"),
        ("followers", "Followers"),
        ("public", "Everyone")
    ]

    public var body: some View {
        NavigationStack {
            List {
                Section {
                    SwoloHeader("Check-ins", eyebrow: "Where you train")
                        .listRowBackground(Color.clear)
                        .listRowSeparator(.hidden)
                        .listRowInsets(EdgeInsets(top: 4, leading: 20, bottom: 8, trailing: 20))
                }
                if let error = store.error {
                    Section {
                        SwoloNotice(error, isError: true)
                            .listRowBackground(Color.clear)
                            .listRowSeparator(.hidden)
                            .listRowInsets(EdgeInsets(top: 4, leading: 20, bottom: 4, trailing: 20))
                    }
                }
                if let active = store.activeCheckIn {
                    Section {
                        activeCard(active)
                            .listRowBackground(Color.clear)
                            .listRowSeparator(.hidden)
                            .listRowInsets(EdgeInsets(top: 4, leading: 20, bottom: 4, trailing: 20))
                    } header: {
                        Text("Training now").swoloEyebrow()
                    }
                } else {
                    Section {
                        checkInCard
                            .listRowBackground(Color.clear)
                            .listRowSeparator(.hidden)
                            .listRowInsets(EdgeInsets(top: 4, leading: 20, bottom: 4, trailing: 20))
                    } header: {
                        Text("Check in").swoloEyebrow()
                    }
                }
                Section {
                    statusCard
                        .listRowBackground(Color.clear)
                        .listRowSeparator(.hidden)
                        .listRowInsets(EdgeInsets(top: 4, leading: 20, bottom: 4, trailing: 20))
                } header: {
                    Text("Active status").swoloEyebrow()
                }
                Section {
                    if store.history.isEmpty && !store.loading {
                        SwoloEmptyState(
                            "No check-ins yet",
                            message: "Your venue check-ins appear here.",
                            systemImage: "mappin.circle"
                        )
                        .listRowBackground(Color.clear)
                        .listRowSeparator(.hidden)
                    }
                    ForEach(store.history) { item in
                        historyCard(item)
                            .listRowBackground(Color.clear)
                            .listRowSeparator(.hidden)
                            .listRowInsets(EdgeInsets(top: 4, leading: 20, bottom: 4, trailing: 20))
                            .swipeActions {
                                Button("Delete history", role: .destructive) {
                                    Task { await store.deleteHistory(item) }
                                }
                            }
                    }
                } header: {
                    Text("History").swoloEyebrow()
                }
                Section {
                    Text("Routine learning is opt-in and derives only aggregate patterns from your check-ins and attended events. You can reset it any time in Settings → Privacy.")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textTertiary)
                        .listRowBackground(Color.clear)
                        .listRowSeparator(.hidden)
                        .listRowInsets(EdgeInsets(top: 4, leading: 20, bottom: 24, trailing: 20))
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .background(SwoloCanvasBackground())
            .refreshable { await store.load() }
            .task { await store.load() }
            .sheet(isPresented: $showStatus) {
                statusForm
            }
        }
    }

    private func activeCard(_ active: CheckIn) -> some View {
        SwoloCard {
            Text(active.venue.name)
                .swoloDisplay(26)
                .foregroundStyle(SwoloPalette.textPrimary)
                .lineLimit(2)
            Text("\(active.verification == "proximity_verified" ? "Location verified" : "Self-reported") · \(active.visibility)")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)
            Text("Ends \(active.expiresAt, style: .relative)")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
            SwoloChip("End check-in", systemImage: "xmark", selected: true) {
                Task { await store.cancel(active) }
            }
        }
    }

    private var checkInCard: some View {
        SwoloCard {
            Picker("Venue", selection: $selectedVenue) {
                Text("Choose a venue").tag(CheckInVenue?.none)
                ForEach(store.venues) { venue in
                    Text(venue.name).tag(CheckInVenue?.some(venue))
                }
            }
            .pickerStyle(.menu)
            .tint(SwoloPalette.textPrimary)
            .foregroundStyle(SwoloPalette.textPrimary)

            Text("Who can see this")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(audiences.indices, id: \.self) { index in
                        SwoloChip(
                            audiences[index].label,
                            selected: visibility == audiences[index].value
                        ) {
                            visibility = audiences[index].value
                        }
                    }
                }
            }
            Toggle("Verify with my location", isOn: $useLocation)
                .font(SwoloType.body)
                .foregroundStyle(SwoloPalette.textPrimary)
                .tint(SwoloPalette.accent)
            if useLocation && location.denied {
                SwoloNotice(
                    "Location permission is unavailable. Check-in will be self-reported; no background location is recorded."
                )
            }
            Stepper("Duration: \(duration) minutes", value: $duration, in: 15...720, step: 15)
                .font(SwoloType.body)
                .foregroundStyle(SwoloPalette.textPrimary)
                .tint(SwoloPalette.accent)
            TextField("Optional note", text: $note)
                .textFieldStyle(SwoloFieldStyle())
            SwoloPrimaryButton(
                store.busy ? "Checking in…" : "Check in",
                systemImage: "mappin.and.ellipse",
                busy: store.busy
            ) {
                guard let venue = selectedVenue else { return }
                Task {
                    var coordinate = useLocation ? await location.request() : nil
                    if useLocation && coordinate == nil {
                        store.notice = "Location was unavailable, so this will be self-reported."
                        coordinate = nil
                    }
                    await store.checkIn(
                        venue: venue,
                        visibility: visibility,
                        location: coordinate,
                        duration: duration,
                        note: note
                    )
                }
            }
            .disabled(store.busy || selectedVenue == nil)
            Text("A check-in is created only when you tap the button. SWOLO never records continuous movement; a foreground fix is used once to confirm you are within 500 m of the venue, then discarded.")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
        }
    }

    private var statusCard: some View {
        SwoloCard {
            if let status = store.status {
                Text(statusLabel(status.kind))
                    .font(SwoloType.headline)
                    .foregroundStyle(SwoloPalette.textPrimary)
                Text("Visible to \(status.audience). Ends \(status.expiresAt, style: .relative).")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
                HStack(spacing: 8) {
                    SwoloChip("Publish new status", selected: true) { showStatus = true }
                    SwoloChip("Clear status") {
                        Task { await store.clearStatus() }
                    }
                }
            } else {
                Text("No status is published.")
                    .font(SwoloType.body)
                    .foregroundStyle(SwoloPalette.textSecondary)
                SwoloSecondaryButton("Publish temporary status", systemImage: "clock") {
                    showStatus = true
                }
            }
        }
    }

    private func historyCard(_ item: CheckIn) -> some View {
        SwoloCard(padding: 16) {
            Text(item.venue.name)
                .font(SwoloType.headline)
                .foregroundStyle(SwoloPalette.textPrimary)
                .lineLimit(1)
            Text("\(item.createdAt.formatted(date: .abbreviated, time: .shortened)) · \(item.endedReason ?? (item.active ? "active" : "ended"))")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)
            Text("Stored as \(item.proximityDistanceM.map { "\($0) m proximity" } ?? "self-reported")")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
        }
    }

    private var statusForm: some View {
        NavigationStack {
            Form {
                Picker("Status", selection: $statusKind) {
                    Text("Training now").tag("training_now")
                    Text("At the gym").tag("at_gym")
                    Text("Available for a session").tag("open_to_session")
                    Text("Finished training").tag("finished")
                }
                Picker("Audience", selection: $statusAudience) {
                    Text("Only me").tag("private")
                    Text("Connections").tag("connections")
                    Text("Followers").tag("followers")
                    Text("Everyone").tag("public")
                }
                Stepper("Expires in \(statusTTL) minutes", value: $statusTTL, in: 15...240, step: 15)
                TextField("Optional note", text: $statusNote)
                    .textFieldStyle(SwoloFieldStyle())
                Section {
                    Text("Your precise coordinates are never shown. Venue is optional and a status is always temporary.")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
            }
            .swoloPlainSurface()
            .navigationTitle("Active status")
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { showStatus = false }
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Publish") {
                        Task {
                            await store.setStatus(
                                kind: statusKind,
                                audience: statusAudience,
                                venueId: store.activeCheckIn?.venue.id,
                                note: statusNote,
                                ttl: statusTTL
                            )
                            showStatus = false
                        }
                    }
                    .foregroundStyle(SwoloPalette.accent)
                }
            }
        }
    }

    private func statusLabel(_ kind: String) -> String {
        switch kind {
        case "training_now": return "Training now"
        case "at_gym": return "At the gym"
        case "open_to_session": return "Available for a session"
        case "finished": return "Finished training"
        default: return kind
        }
    }
}
