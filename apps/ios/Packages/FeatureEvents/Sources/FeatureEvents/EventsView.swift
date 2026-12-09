import Foundation
import PhotosUI
import SwoloSession
import SwiftUI
import UIKit

public struct EventsView: View {
    @StateObject private var model: EventsModel
    @State private var showCreate = false

    public init(baseURL: URL, session: SessionManager, clientVersion: String) {
        _model = StateObject(
            wrappedValue: EventsModel(
                baseURL: baseURL,
                session: session,
                clientVersion: clientVersion
            )
        )
    }

    public var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                if model.loading { ProgressView().padding(4) }
                messageBanner
                content
            }
            .navigationTitle("Events")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button {
                        showCreate = true
                    } label: {
                        Label("Create event", systemImage: "plus")
                    }
                }
            }
            .task { await model.load() }
            .sheet(isPresented: $showCreate) {
                CreateEventView(model: model, taxonomy: model.taxonomy)
            }
            .sheet(item: $model.selectedEvent) { event in
                EventDetailView(model: model, eventID: event.id)
            }
        }
    }

    @ViewBuilder
    private var messageBanner: some View {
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

    private var content: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 10) {
                Text("Join a session, put out an open invite, or organise something recurring.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)

                HStack {
                    TextField("Search activities", text: $model.searchText)
                        .textFieldStyle(.roundedBorder)
                        .onSubmit { Task { await model.search() } }
                    Button("Search") { Task { await model.search() } }
                        .buttonStyle(.borderedProminent)
                }

                HStack {
                    Menu {
                        Button("Any activity") { model.activityID = nil }
                        ForEach(model.taxonomy.prefix(80)) { activity in
                            Button(activity.name) { model.activityID = activity.id }
                        }
                    } label: {
                        Label(model.selectedActivityName ?? "Activity", systemImage: "figure.run")
                    }
                    .buttonStyle(.bordered)
                    Spacer()
                    Toggle("Open invites", isOn: $model.openInvitesOnly)
                        .toggleStyle(.switch)
                        .font(.footnote)
                }

                Picker("Period", selection: $model.period) {
                    Text("Upcoming").tag("upcoming")
                    Text("Past").tag("past")
                }
                .pickerStyle(.segmented)
                .onChange(of: model.period) { _, _ in
                    Task { await model.search() }
                }

                if model.events.isEmpty && !model.loading {
                    Text("No events matched. Try another activity or create one.")
                        .foregroundStyle(.secondary)
                        .padding(.vertical)
                }

                ForEach(model.events) { event in
                    Button {
                        Task { await model.openEvent(event.id) }
                    } label: {
                        EventCard(event: event)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding()
        }
    }
}

private struct EventCard: View {
    let event: CommunityEvent

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(event.title).font(.headline)
                    Text(event.activity?.name ?? "Activity")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                if event.isOpenInvite == true {
                    Text("OPEN INVITE")
                        .font(.caption2.bold())
                        .padding(.horizontal, 6)
                        .background(Color.green.opacity(0.18), in: Capsule())
                }
            }
            Text("\(event.startsAt) · \(event.timezone ?? "local time")")
                .font(.caption)
            Label(event.locationLabel, systemImage: "mappin")
                .font(.caption)
            HStack(spacing: 10) {
                Label(
                    "\(event.goingCount) going" + (event.capacity.map { "/\($0)" } ?? ""),
                    systemImage: "person.2"
                )
                if let remaining = event.spotsRemaining {
                    Text(remaining == 0 ? "Full" : "\(remaining) spaces")
                }
                if (event.waitlistCount ?? 0) > 0 {
                    Text("\(event.waitlistCount ?? 0) waitlisted")
                }
            }
            .font(.caption)
            .foregroundStyle(.secondary)
            if let level = event.level {
                Text(level.replacingOccurrences(of: "_", with: " ").capitalized)
                    .font(.caption2)
            }
            if event.isCancelled {
                Text("Cancelled").font(.caption.bold()).foregroundStyle(.red)
            } else if event.viewerRsvpState == "going" {
                Label("Going", systemImage: "checkmark.circle.fill").font(.caption)
            } else if let position = event.viewerWaitlistPosition {
                Label("Waitlist #\(position)", systemImage: "clock").font(.caption)
            } else if event.viewerRsvpState == "requested" {
                Label("Request pending", systemImage: "hourglass").font(.caption)
            }
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
    }
}

// MARK: - Event detail

struct EventDetailView: View {
    @ObservedObject var model: EventsModel
    let eventID: UUID
    @Environment(\.dismiss) private var dismiss
    @State private var tab = 0
    @State private var showCancel = false
    @State private var showRecap = false
    @State private var showAlbum = false
    @State private var showPhotoPicker = false
    @State private var photoItem: PhotosPickerItem?
    @State private var photoAlbum: EventAlbum?
    @State private var showInvite = false
    @State private var showReport = false
    @State private var showEdit = false
    @State private var showAcceptRequest = false
    @State private var showRejectRequest = false

    private var event: CommunityEvent? {
        model.selectedEvent?.id == eventID ? model.selectedEvent : nil
    }

    var body: some View {
        NavigationStack {
            Group {
                if let event {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 12) {
                            header(event)
                            Picker("Event section", selection: $tab) {
                                Text("Details").tag(0)
                                Text("People").tag(1)
                                Text("Albums").tag(2)
                                Text("Feedback").tag(3)
                                Text("Updates").tag(4)
                            }
                            .pickerStyle(.segmented)
                            switch tab {
                            case 0: details(event)
                            case 1: people(event)
                            case 2: albums(event)
                            case 3: feedback(event)
                            default: updates(event)
                            }
                        }
                        .padding()
                    }
                } else if model.detailLoading {
                    ProgressView()
                } else {
                    ContentUnavailableView("Event unavailable", systemImage: "calendar")
                }
            }
            .navigationTitle(event?.title ?? "Event")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") {
                        model.closeEvent()
                        dismiss()
                    }
                }
                if event != nil {
                    ToolbarItem(placement: .primaryAction) {
                        Menu {
                            Button("Edit event") { showEdit = true }
                            if event?.seriesId != nil {
                                Button("Manage series") { Task { await model.loadSeries() } }
                            }
                            Button("Cancel event/series", role: .destructive) { showCancel = true }
                            Button("Report") { showReport = true }
                        } label: {
                            Image(systemName: "ellipsis.circle")
                        }
                    }
                }
            }
            .task(id: eventID) { await model.openEvent(eventID) }
            .sheet(isPresented: $showRecap) {
                TextEntrySheet(
                    title: "Publish recap",
                    prompt: "What happened, and what should participants know?",
                    actionTitle: "Publish"
                ) { text in
                    await model.publishRecap(text)
                }
            }
            .sheet(isPresented: $showAlbum) {
                AlbumCreateSheet { title, description in
                    await model.createAlbum(title: title, description: description)
                }
            }
            .photosPicker(isPresented: $showPhotoPicker, selection: $photoItem, matching: .images)
            .onChange(of: photoItem) { _, item in
                guard let item, let album = photoAlbum else { return }
                Task {
                    guard let raw = try? await item.loadTransferable(type: Data.self) else {
                        photoItem = nil
                        return
                    }
                    let data = UIImage(data: raw)?.jpegData(compressionQuality: 0.85) ?? raw
                    guard data.count <= 10 * 1024 * 1024 else {
                        photoItem = nil
                        return
                    }
                    _ = await model.uploadAlbumPhoto(album: album, data: data)
                    photoItem = nil
                }
            }
            .sheet(isPresented: $showInvite) {
                UUIDEntrySheet(
                    title: "Invite participant",
                    prompt: "Member user ID",
                    actionTitle: "Invite"
                ) { id in
                    await model.invite(userID: id)
                }
            }
            .sheet(isPresented: $showAcceptRequest) {
                UUIDEntrySheet(
                    title: "Accept join request",
                    prompt: "Member user ID",
                    actionTitle: "Accept"
                ) { id in
                    await model.acceptJoinRequest(userID: id)
                    return true
                }
            }
            .sheet(isPresented: $showRejectRequest) {
                UUIDEntrySheet(
                    title: "Reject join request",
                    prompt: "Member user ID",
                    actionTitle: "Reject"
                ) { id in
                    await model.rejectJoinRequest(userID: id)
                    return true
                }
            }
            .sheet(isPresented: $showReport) {
                ReportEventSheet { reason, detail in
                    await model.report(reason: reason, detail: detail)
                }
            }
            .sheet(isPresented: $showEdit) {
                if let event { EventEditSheet(model: model, event: event) }
            }
            .sheet(isPresented: $model.showSeries) {
                if let series = model.seriesInfo {
                    SeriesEditorView(model: model, series: series)
                }
            }
            .confirmationDialog(
                "Cancel this event?",
                isPresented: $showCancel,
                titleVisibility: .visible
            ) {
                if event?.seriesId != nil {
                    Button("Cancel this session only", role: .destructive) {
                        Task { await model.cancelEvent(scope: "instance", reason: "Cancelled by organiser"); dismiss() }
                    }
                    Button("Cancel whole series", role: .destructive) {
                        Task { await model.cancelEvent(scope: "series", reason: "Cancelled by organiser"); dismiss() }
                    }
                } else {
                    Button("Cancel event", role: .destructive) {
                        Task { await model.cancelEvent(scope: "instance", reason: "Cancelled by organiser"); dismiss() }
                    }
                }
            }
        }
    }

    private func header(_ event: CommunityEvent) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(event.title).font(.title2.bold())
                    Text(event.activity?.name ?? "Activity")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                VStack(alignment: .trailing) {
                    Text(event.visibility?.replacingOccurrences(of: "_", with: " ").capitalized ?? "Event")
                        .font(.caption2)
                    Text(event.joinPolicy?.replacingOccurrences(of: "_", with: " ").capitalized ?? "")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }
            if event.isCancelled {
                Label("Cancelled: \(event.cancelledReason ?? "No reason given")", systemImage: "xmark.octagon")
                    .font(.footnote)
                    .foregroundStyle(.red)
            }
            Text("\(event.startsAt) · \(event.timezone ?? "local time")")
            if let duration = event.durationMinutes {
                Text("\(duration) minutes").font(.footnote)
            }
            Label(event.locationLabel, systemImage: "mappin.and.ellipse")
                .font(.footnote)
            HStack(spacing: 10) {
                Label(
                    "\(event.goingCount) going" + (event.capacity.map { "/\($0)" } ?? ""),
                    systemImage: "person.2"
                )
                if (event.waitlistCount ?? 0) > 0 {
                    Label("\(event.waitlistCount ?? 0) waiting", systemImage: "clock")
                }
                if let price = event.price {
                    Label(price.label, systemImage: "sterlingsign.circle")
                }
            }
            .font(.caption)
            if let organiser = event.organiser {
                Text("Organiser: \(organiser.displayName)@\(organiser.username)")
                    .font(.footnote)
            }
            if let note = event.organiserContactNote { Text(note).font(.footnote) }
            if event.beginnerFriendly == true {
                Label("Beginner friendly", systemImage: "leaf").font(.caption)
            }
            if event.allAbilitiesWelcome == true {
                Label("All abilities welcome", systemImage: "figure.roll").font(.caption)
            }
            if let club = event.club { Text("Club: \(club.name)").font(.caption) }
            if let crew = event.crew { Text("Crew: \(crew.name)").font(.caption) }
            rsvpControls(event)
        }
        .padding()
        .background(Color.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 14))
    }

    @ViewBuilder
    private func rsvpControls(_ event: CommunityEvent) -> some View {
        if !event.isCancelled {
            VStack(alignment: .leading, spacing: 6) {
                if let state = event.viewerRsvpState {
                    Text("Your RSVP: \(state.replacingOccurrences(of: "_", with: " "))")
                        .font(.footnote)
                }
                if let position = event.viewerWaitlistPosition {
                    Text("Waitlist position: \(position)").font(.footnote)
                }
                if let attendance = event.viewerAttendanceState {
                    Text("Attendance: \(attendance.replacingOccurrences(of: "_", with: " "))")
                        .font(.footnote)
                }
                if event.viewerRsvpState == "requested" {
                    Label("Join request waiting for the organiser", systemImage: "hourglass")
                        .font(.footnote)
                }
                if let position = event.viewerWaitlistPosition {
                    Label("You are number \(position) on the waitlist", systemImage: "clock")
                        .font(.footnote)
                }
                HStack {
                    if event.joinPolicy == "invite_only" && event.viewerRsvpState == nil {
                        Button("Accept invitation") {
                            Task { await model.respondToInvitation(accept: true) }
                        }
                        .buttonStyle(.borderedProminent)
                        Button("Decline", role: .destructive) {
                            Task { await model.respondToInvitation(accept: false) }
                        }
                    } else if event.viewerWaitlistPosition != nil {
                        EmptyView()
                    } else if event.isFull && event.viewerRsvpState != "going" {
                        Button("Join waitlist") {
                            Task { await model.joinWaitlist() }
                        }
                        .buttonStyle(.borderedProminent)
                    } else {
                        Button(event.joinPolicy == "request" ? "Request to join" : "Going") {
                            Task { await model.rsvp("going") }
                        }
                        .buttonStyle(.borderedProminent)
                        Button("Interested") { Task { await model.rsvp("interested") } }
                    }
                    if event.allowMaybe == true && event.viewerWaitlistPosition == nil {
                        Button("Maybe") { Task { await model.rsvp("maybe") } }
                    }
                    if event.viewerRsvpState != nil {
                        Button("Not going") { Task { await model.rsvp("not_going") } }
                        Button("Withdraw", role: .destructive) {
                            Task { await model.withdraw() }
                        }
                    }
                }
                .font(.footnote)
                if event.viewerWaitlistPosition != nil {
                    Button("Leave waitlist", role: .destructive) {
                        Task { await model.leaveWaitlist() }
                    }
                    .font(.footnote)
                }
                if event.viewerRsvpState == "going" {
                    Button("Confirm attendance") {
                        Task { await model.confirmAttendance() }
                    }
                    .buttonStyle(.bordered)
                    Text("An RSVP is not proof of attendance. Confirming records your intent; organisers record actual attendance.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                Toggle(
                    "Show me in the participant list",
                    isOn: Binding(
                        get: { model.visibleToOthers },
                        set: { value in Task { await model.setVisibility(visible: value) } }
                    )
                )
                .font(.footnote)
            }
        }
    }

    @ViewBuilder
    private func details(_ event: CommunityEvent) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            if let description = event.description { Text(description) }
            if let welcome = event.welcomeMessage, !welcome.isEmpty {
                Text(welcome).font(.footnote).italic()
            }
            detailRow("Experience", event.level?.replacingOccurrences(of: "_", with: " "))
            detailRow("Intensity", event.intensity)
            detailRow("Equipment", event.equipment)
            detailRow("Accessibility", event.accessibilityNotes)
            if event.accessibilityVerified == true {
                Label("Accessibility details verified", systemImage: "checkmark.seal")
                    .font(.caption)
            }
            detailRow("Cancellation policy", event.cancellationPolicy)
            detailRow("Emergency contact", event.emergencyContactNote)
            if let price = event.price {
                detailRow("Price", price.label)
            }
            if let points = event.meetingPoint {
                Text(String(format: "Meeting point: %.4f, %.4f", points.latitude, points.longitude))
                    .font(.footnote)
                Text("Coordinates are approximate until the organiser shares a precise meeting point.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            if let recap = event.recap, !recap.isEmpty {
                Divider()
                Text("Recap").font(.headline)
                Text(recap)
            }

            Divider()
            Text("Organiser tools").font(.headline)
            Text("These actions are checked against your event role by the server.")
                .font(.caption)
                .foregroundStyle(.secondary)
            HStack {
                Button("Attendance ledger") { Task { await model.loadAttendance() } }
                Button("Publish recap") { showRecap = true }
                Button("Invite") { showInvite = true }
            }
            .font(.footnote)
            HStack {
                Button("Accept join request") { showAcceptRequest = true }
                Button("Reject join request", role: .destructive) { showRejectRequest = true }
            }
            .font(.footnote)
            if let series = event.seriesId {
                Button("Manage recurring series \(series.uuidString.prefix(8))…") {
                    Task { await model.loadSeries() }
                }
                .font(.footnote)
            }
            if event.joinPolicy == "invite_only" {
                HStack {
                    Button("Accept invitation") { Task { await model.respondToInvitation(accept: true) } }
                    Button("Decline invitation", role: .destructive) {
                        Task { await model.respondToInvitation(accept: false) }
                    }
                }
                .font(.footnote)
            }
        }
    }

    @ViewBuilder
    private func detailRow(_ label: String, _ value: String?) -> some View {
        if let value, !value.isEmpty {
            VStack(alignment: .leading, spacing: 2) {
                Text(label).font(.caption).foregroundStyle(.secondary)
                Text(value)
            }
        }
    }

    @ViewBuilder
    private func people(_ event: CommunityEvent) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Participants").font(.headline)
                Spacer()
                Button("Load") { Task { await model.loadAttendance() } }
            }
            if let attendance = model.attendance {
                Text(
                    "Going \(attendance.summary.going) · Confirmed \(attendance.summary.confirmed) · " +
                        "Checked in \(attendance.summary.checkedIn) · No-show \(attendance.summary.noShow) · " +
                        "Cancelled \(attendance.summary.cancelled)"
                )
                .font(.footnote)
                Text("RSVP and attendance are separate records. No-show is never inferred from an RSVP.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                ForEach(attendance.data) { record in
                    HStack {
                        VStack(alignment: .leading) {
                            Text(record.user?.displayName ?? "Member").font(.subheadline.bold())
                            Text(record.state.replacingOccurrences(of: "_", with: " ").capitalized)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                        Menu("Record") {
                            ForEach(["confirmed", "checked_in", "no_show", "cancelled"], id: \.self) { state in
                                Button(state.replacingOccurrences(of: "_", with: " ").capitalized) {
                                    Task {
                                        await model.recordAttendance(
                                            state: state,
                                            userID: record.user?.userId
                                        )
                                    }
                                }
                            }
                        }
                        .font(.footnote)
                    }
                    .padding(.vertical, 3)
                }
            }
            if !model.participants.isEmpty {
                Divider()
                Text("Visible participants").font(.headline)
                ForEach(model.participants) { participant in
                    HStack {
                        Text(participant.user?.displayName ?? "Member")
                        Spacer()
                        if participant.attendanceState != nil {
                            Text(participant.attendanceState ?? "")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        if participant.user != nil {
                            Button("Connect") {
                                Task { await model.connectWith(participant) }
                            }
                            .buttonStyle(.borderless)
                            .font(.caption)
                        }
                    }
                    .font(.footnote)
                }
            }
            if model.attendance == nil {
                Text("The organiser attendance ledger is protected. Loading it without permission returns a clear server error.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
        }
    }

    @ViewBuilder
    private func albums(_ event: CommunityEvent) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Shared albums").font(.headline)
                Spacer()
                Button("New album") { showAlbum = true }
            }
            if model.albums.isEmpty {
                Text("No shared photographs yet.").foregroundStyle(.secondary)
            }
            ForEach(model.albums) { album in
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(album.title).font(.subheadline.bold())
                        Spacer()
                        Button("Add photo") {
                            photoAlbum = album
                            showPhotoPicker = true
                        }
                        .font(.caption)
                    }
                    if let description = album.description { Text(description).font(.footnote) }
                    Text("\(album.items?.count ?? 0) photos").font(.caption).foregroundStyle(.secondary)
                    ForEach(album.items ?? []) { item in
                        if let url = item.url, let imageURL = URL(string: url) {
                            AsyncImage(url: imageURL) { phase in
                                switch phase {
                                case .success(let image): image.resizable().scaledToFit()
                                default: EmptyView()
                                }
                            }
                            .frame(maxHeight: 180)
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                        } else {
                            Text("Photo pending processing").font(.caption2).foregroundStyle(.secondary)
                        }
                    }
                }
                .padding()
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
            }
        }
    }

    @ViewBuilder
    private func feedback(_ event: CommunityEvent) -> some View {
        EventFeedbackView(model: model, summary: model.feedback)
    }

    private func updates(_ event: CommunityEvent) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Event changes").font(.headline)
            if model.changes.isEmpty {
                Text("No material changes recorded.").foregroundStyle(.secondary)
            }
            ForEach(model.changes) { change in
                VStack(alignment: .leading, spacing: 2) {
                    Text(change.reason ?? "Event updated").font(.subheadline.bold())
                    Text(change.createdAt ?? "").font(.caption2).foregroundStyle(.secondary)
                    if let after = change.after {
                        Text(describe(after)).font(.caption)
                    }
                }
                .padding()
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
            }
            if !model.suggestions.isEmpty {
                Divider()
                Text("Related future activities").font(.headline)
                ForEach(model.suggestions) { suggestion in
                    Button {
                        Task { await model.openEvent(suggestion.id) }
                    } label: {
                        HStack {
                            VStack(alignment: .leading) {
                                Text(suggestion.title).font(.subheadline.bold())
                                Text("\(suggestion.startsAt) · \(suggestion.locationLabel)")
                                    .font(.caption)
                            }
                            Spacer()
                            Image(systemName: "chevron.right")
                        }
                        .padding()
                        .background(Color.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private func describe(_ value: EventJSONValue) -> String {
        switch value {
        case .string(let text): return text
        case .number(let number): return String(number)
        case .bool(let flag): return flag ? "Yes" : "No"
        case .null: return "—"
        case .array(let list): return list.map(describe).joined(separator: ", ")
        case .object(let object):
            return object.map { "\($0.key): \(describe($0.value))" }.joined(separator: ", ")
        }
    }
}

private struct EventFeedbackView: View {
    @ObservedObject var model: EventsModel
    let summary: EventFeedbackSummary?
    @State private var rating = 5
    @State private var comment = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Participant feedback").font(.headline)
            if let summary {
                Text(
                    summary.average.map { String(format: "%.1f / 5", $0) } ?? "No ratings yet"
                )
                .font(.title3.bold())
                Text("\(summary.count) responses").font(.caption).foregroundStyle(.secondary)
                ForEach(Array(summary.data.enumerated()), id: \.offset) { _, entry in
                    VStack(alignment: .leading) {
                        Text("\(entry.rating) / 5").font(.caption.bold())
                        if let text = entry.body { Text(text).font(.footnote) }
                    }
                    .padding(.vertical, 2)
                }
            } else {
                Text("No feedback loaded.").foregroundStyle(.secondary)
            }
            Divider()
            Text("Leave feedback").font(.headline)
            Stepper("Rating: \(rating)", value: $rating, in: 1...5)
            TextField("What should others know?", text: $comment, axis: .vertical)
                .textFieldStyle(.roundedBorder)
                .lineLimit(2...5)
            Button("Submit feedback") {
                Task { await model.submitFeedback(rating: rating, body: comment) }
            }
            .buttonStyle(.borderedProminent)
        }
    }
}

// MARK: - Sheets

private struct TextEntrySheet: View {
    let title: String
    let prompt: String
    let actionTitle: String
    let action: (String) async -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var busy = false

    var body: some View {
        NavigationStack {
            Form {
                TextField(prompt, text: $text, axis: .vertical)
                    .lineLimit(4...10)
            }
            .navigationTitle(title)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(actionTitle) {
                        Task {
                            busy = true
                            await action(text)
                            busy = false
                            dismiss()
                        }
                    }
                    .disabled(busy || text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
        }
    }
}

private struct UUIDEntrySheet: View {
    let title: String
    let prompt: String
    let actionTitle: String
    let action: (UUID) async -> Bool
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var busy = false

    var body: some View {
        NavigationStack {
            Form {
                TextField(prompt, text: $text)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                Text("Use an ID shared with you in the app. The server checks that the target and your role are valid.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            .navigationTitle(title)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(actionTitle) {
                        guard let id = UUID(uuidString: text.trimmingCharacters(in: .whitespaces)) else { return }
                        Task {
                            busy = true
                            let done = await action(id)
                            busy = false
                            if done { dismiss() }
                        }
                    }
                    .disabled(busy || UUID(uuidString: text.trimmingCharacters(in: .whitespaces)) == nil)
                }
            }
        }
    }
}

private struct AlbumCreateSheet: View {
    let action: (String, String) async -> Bool
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var description = ""
    @State private var busy = false

    var body: some View {
        NavigationStack {
            Form {
                TextField("Album title", text: $title)
                TextField("Description (optional)", text: $description, axis: .vertical)
            }
            .navigationTitle("Shared album")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Create") {
                        Task {
                            busy = true
                            let created = await action(title, description)
                            busy = false
                            if created { dismiss() }
                        }
                    }
                    .disabled(busy || title.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
    }
}

private struct ReportEventSheet: View {
    let action: (String, String) async -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var reason = "safety"
    @State private var detail = ""

    var body: some View {
        NavigationStack {
            Form {
                Picker("Reason", selection: $reason) {
                    Text("Safety").tag("safety")
                    Text("Harassment").tag("harassment")
                    Text("Misleading").tag("misleading")
                    Text("Venue").tag("venue")
                    Text("Other").tag("other")
                }
                TextField("What should the safety team know?", text: $detail, axis: .vertical)
                    .lineLimit(3...8)
            }
            .navigationTitle("Report event")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Report") {
                        Task {
                            await action(reason, detail)
                            dismiss()
                        }
                    }
                }
            }
        }
    }
}

struct EventEditSheet: View {
    @ObservedObject var model: EventsModel
    let event: CommunityEvent
    @Environment(\.dismiss) private var dismiss
    @State private var title: String
    @State private var description: String
    @State private var capacity: String
    @State private var startsAt: String
    @State private var venueID: String
    @State private var meetingLatitude: String
    @State private var meetingLongitude: String
    @State private var accessibility: String
    @State private var notify = true

    init(model: EventsModel, event: CommunityEvent) {
        self.model = model
        self.event = event
        _title = State(initialValue: event.title)
        _description = State(initialValue: event.description ?? "")
        _capacity = State(initialValue: event.capacity.map(String.init) ?? "")
        _startsAt = State(initialValue: event.startsAt)
        _venueID = State(initialValue: event.venue?.id.uuidString ?? "")
        _meetingLatitude = State(initialValue: event.meetingPoint.map { String($0.latitude) } ?? "")
        _meetingLongitude = State(initialValue: event.meetingPoint.map { String($0.longitude) } ?? "")
        _accessibility = State(initialValue: event.accessibilityNotes ?? "")
    }

    var body: some View {
        NavigationStack {
            Form {
                TextField("Title", text: $title)
                TextField("Description", text: $description, axis: .vertical)
                    .lineLimit(2...6)
                TextField("Capacity", text: $capacity).keyboardType(.numberPad)
                TextField("Starts at (ISO-8601)", text: $startsAt)
                    .textInputAutocapitalization(.never)
                TextField("Venue ID", text: $venueID)
                    .textInputAutocapitalization(.never)
                TextField("Meeting latitude", text: $meetingLatitude)
                    .keyboardType(.numbersAndPunctuation)
                TextField("Meeting longitude", text: $meetingLongitude)
                    .keyboardType(.numbersAndPunctuation)
                TextField("Accessibility notes", text: $accessibility, axis: .vertical)
                Toggle("Notify participants of material changes", isOn: $notify)
            }
            .navigationTitle("Edit event")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        Task {
                            await model.editSelectedEvent(
                                title: title,
                                description: description,
                                capacity: Int(capacity),
                                startsAt: startsAt,
                                venueID: UUID(uuidString: venueID.trimmingCharacters(in: .whitespaces)),
                                meetingLatitude: Double(meetingLatitude),
                                meetingLongitude: Double(meetingLongitude),
                                locationNotes: accessibility,
                                notify: notify
                            )
                            dismiss()
                        }
                    }
                    .disabled(title.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
    }
}

struct SeriesEditorView: View {
    @ObservedObject var model: EventsModel
    let series: EventSeriesInfo
    @Environment(\.dismiss) private var dismiss
    @State private var title: String
    @State private var description: String
    @State private var capacity: String
    @State private var rrule: String
    @State private var endsOn: String
    @State private var notify = true
    @State private var cancelReason = ""

    init(model: EventsModel, series: EventSeriesInfo) {
        self.model = model
        self.series = series
        _title = State(initialValue: series.title ?? "")
        _description = State(initialValue: series.instances?.first?.description ?? "")
        _capacity = State(initialValue: series.instances?.first?.capacity.map(String.init) ?? "")
        _rrule = State(initialValue: series.rrule)
        _endsOn = State(initialValue: series.endsOn ?? "")
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Series") {
                    TextField("Title", text: $title)
                    TextField("RRULE", text: $rrule)
                        .textInputAutocapitalization(.characters)
                    TextField("Ends on (YYYY-MM-DD)", text: $endsOn)
                    TextField("Capacity", text: $capacity).keyboardType(.numberPad)
                    TextField("Description", text: $description, axis: .vertical)
                    Toggle("Notify participants", isOn: $notify)
                }
                Section("Instances") {
                    Text("\(series.instances?.count ?? series.instancesCreated ?? 0) sessions")
                    ForEach(series.instances ?? []) { instance in
                        Text("\(instance.startsAt) · \(instance.status)")
                            .font(.footnote)
                    }
                }
                Section("Cancel series") {
                    TextField("Reason", text: $cancelReason, axis: .vertical)
                    Button("Cancel whole series", role: .destructive) {
                        Task {
                            if await model.cancelSeries(reason: cancelReason) { dismiss() }
                        }
                    }
                    .disabled(cancelReason.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .navigationTitle("Recurring series")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        Task {
                            await model.updateSeries(
                                title: title,
                                description: description,
                                capacity: Int(capacity),
                                rrule: rrule,
                                endsOn: endsOn,
                                notify: notify
                            )
                        }
                    }
                }
            }
        }
    }
}
