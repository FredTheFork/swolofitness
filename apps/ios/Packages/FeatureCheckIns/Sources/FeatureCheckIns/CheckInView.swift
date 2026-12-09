import SwoloSession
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

    public var body: some View {
        NavigationStack {
            Form {
                if let error = store.error {
                    Section { Text(error).foregroundStyle(.red) }
                }
                if let active = store.activeCheckIn {
                    Section("Training now") {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(active.venue.name).font(.headline)
                            Text("\(active.verification == "proximity_verified" ? "Location verified" : "Self-reported") · \(active.visibility)")
                                .font(.caption).foregroundStyle(.secondary)
                            Text("Ends \(active.expiresAt, style: .relative)")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        Button("End check-in", role: .destructive) {
                            Task { await store.cancel(active) }
                        }
                    }
                } else {
                    Section("Check in") {
                        Picker("Venue", selection: $selectedVenue) {
                            Text("Choose a venue").tag(CheckInVenue?.none)
                            ForEach(store.venues) { venue in
                                Text(venue.name).tag(CheckInVenue?.some(venue))
                            }
                        }
                        Picker("Who can see this", selection: $visibility) {
                            Text("Only me").tag("private")
                            Text("Connections").tag("connections")
                            Text("Followers").tag("followers")
                            Text("Everyone").tag("public")
                        }
                        Toggle("Verify with my location", isOn: $useLocation)
                        if useLocation && location.denied {
                            Text("Location permission is unavailable. Check-in will be self-reported; no background location is recorded.")
                                .font(.footnote).foregroundStyle(.secondary)
                        }
                        Stepper("Duration: \(duration) minutes", value: $duration, in: 15...720, step: 15)
                        TextField("Optional note", text: $note)
                    }
                    Section {
                        Button(store.busy ? "Checking in…" : "Check in") {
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
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                }

                Section("Active status") {
                    if let status = store.status {
                        VStack(alignment: .leading) {
                            Text(statusLabel(status.kind)).font(.headline)
                            Text("Visible to \(status.audience). Ends \(status.expiresAt, style: .relative).")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        Button("Clear status", role: .destructive) {
                            Task { await store.clearStatus() }
                        }
                    }
                    Button("Publish temporary status") { showStatus = true }
                }

                Section("History") {
                    if store.history.isEmpty && !store.loading {
                        Text("No check-ins yet.").foregroundStyle(.secondary)
                    }
                    ForEach(store.history) { item in
                        VStack(alignment: .leading, spacing: 3) {
                            Text(item.venue.name).font(.headline)
                            Text("\(item.createdAt.formatted(date: .abbreviated, time: .shortened)) · \(item.endedReason ?? (item.active ? "active" : "ended"))")
                                .font(.caption).foregroundStyle(.secondary)
                            Text("Stored as \(item.proximityDistanceM.map { "\($0) m proximity" } ?? "self-reported")")
                                .font(.caption2).foregroundStyle(.secondary)
                        }
                        .swipeActions {
                            Button("Delete history", role: .destructive) {
                                Task { await store.deleteHistory(item) }
                            }
                        }
                    }
                }
                Section {
                    Text("Routine learning is opt-in and derives only aggregate patterns from your check-ins and attended events. You can reset it any time in Settings → Privacy.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Check-ins")
            .refreshable { await store.load() }
            .task { await store.load() }
            .sheet(isPresented: $showStatus) {
                statusForm
            }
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
                Section {
                    Text("Your precise coordinates are never shown. Venue is optional and a status is always temporary.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Active status")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { showStatus = false }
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
