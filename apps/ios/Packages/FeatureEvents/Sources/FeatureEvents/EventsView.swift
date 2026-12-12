import Foundation
import PhotosUI
import SwoloSession
import SwoloUI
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
            SwoloScreen("Events", eyebrow: "Train with others") {
                SwoloIconButton("plus", label: "Create event") {
                    showCreate = true
                }
            } content: {
                if model.loading {
                    SwoloLoading()
                }
                messageBanner

                Text("Join a session, put out an open invite, or organise something recurring.")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                HStack(spacing: 8) {
                    TextField("Search activities", text: $model.searchText)
                        .textFieldStyle(SwoloFieldStyle())
                        .onSubmit { Task { await model.search() } }
                    SwoloIconButton("magnifyingglass", label: "Search") {
                        Task { await model.search() }
                    }
                }

                HStack(spacing: 8) {
                    Menu {
                        Button("Any activity") { model.activityID = nil }
                        ForEach(model.taxonomy.prefix(80)) { activity in
                            Button(activity.name) { model.activityID = activity.id }
                        }
                    } label: {
                        SwoloChip(
                            model.selectedActivityName ?? "Activity",
                            systemImage: "figure.run",
                            selected: model.activityID != nil
                        )
                    }
                    Spacer(minLength: 0)
                }

                Toggle("Open invites", isOn: $model.openInvitesOnly)
                    .toggleStyle(.switch)
                    .tint(SwoloPalette.accent)
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)

                HStack(spacing: 8) {
                    SwoloChip("Upcoming", selected: model.period == "upcoming") {
                        model.period = "upcoming"
                        Task { await model.search() }
                    }
                    SwoloChip("Past", selected: model.period == "past") {
                        model.period = "past"
                        Task { await model.search() }
                    }
                    Spacer(minLength: 0)
                }

                if model.events.isEmpty && !model.loading {
                    SwoloEmptyState(
                        "No events matched",
                        message: "Try another activity or create one.",
                        systemImage: "calendar"
                    )
                }

                VStack(spacing: 12) {
                    ForEach(model.events) { event in
                        Button {
                            Task { await model.openEvent(event.id) }
                        } label: {
                            EventCard(event: event)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .toolbar(.hidden, for: .navigationBar)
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
            HStack(alignment: .top, spacing: 8) {
                SwoloNotice(text, isError: model.error != nil)
                Button("Dismiss") { model.dismissMessages() }
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textTertiary)
            }
            .padding(.vertical, 2)
        }
    }
}

private struct EventCard: View {
    let event: CommunityEvent

    var body: some View {
        SwoloCard {
            HStack(alignment: .top, spacing: 10) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(event.title)
                        .font(SwoloType.headline)
                        .foregroundStyle(SwoloPalette.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(event.activity?.name ?? "Activity")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
                Spacer(minLength: 0)
                if event.isOpenInvite == true {
                    Text("OPEN INVITE")
                        .font(SwoloType.meta)
                        .tracking(1)
                        .foregroundStyle(SwoloPalette.textInverse)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .background(
                            SwoloPalette.paper,
                            in: RoundedRectangle(
                                cornerRadius: SwoloRadius.chip,
                                style: .continuous
                            )
                        )
                }
            }

            Text("\(event.startsAt) · \(event.timezone ?? "local time")")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)

            Label(event.locationLabel, systemImage: "mappin")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)

            HStack(alignment: .top, spacing: 22) {
                SwoloStat(
                    value: "\(event.goingCount)",
                    label: event.capacity.map { "going of \($0)" } ?? "going"
                )
                if let remaining = event.spotsRemaining {
                    SwoloStat(value: "\(remaining)", label: remaining == 0 ? "full" : "spaces")
                }
                if (event.waitlistCount ?? 0) > 0 {
                    SwoloStat(value: "\(event.waitlistCount ?? 0)", label: "waitlisted")
                }
                Spacer(minLength: 0)
                if event.isCancelled {
                    SwoloChip("Cancelled", systemImage: "xmark.octagon")
                } else if event.viewerRsvpState == "going" {
                    SwoloChip("Going", systemImage: "checkmark.circle.fill", selected: true)
                } else if let position = event.viewerWaitlistPosition {
                    SwoloChip("Waitlist #\(position)", systemImage: "clock")
                } else if event.viewerRsvpState == "requested" {
                    SwoloChip("Request pending", systemImage: "hourglass")
                }
            }

            if let level = event.level {
                Text(level.replacingOccurrences(of: "_", with: " ").capitalized)
                    .swoloEyebrow()
            }
        }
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
            ScrollView {
                Group {
                    if let event {
                        VStack(alignment: .leading, spacing: 14) {
                            header(event)
                            sectionPicker
                            switch tab {
                            case 0: details(event)
                            case 1: people(event)
                            case 2: albums(event)
                            case 3: feedback(event)
                            default: updates(event)
                            }
                        }
                        .padding(.horizontal, SwoloMetrics.screenPadding)
                        .padding(.top, 8)
                        .padding(.bottom, 32)
                    } else if model.detailLoading {
                        SwoloLoading()
                    } else {
                        SwoloEmptyState(
                            "Event unavailable",
                            message: "It may have been cancelled or removed.",
                            systemImage: "calendar"
                        )
                        .padding()
                    }
                }
            }
            .swoloCanvas()
            .navigationTitle(event?.title ?? "Event")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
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
            .tint(SwoloPalette.accent)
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

    private var sectionPicker: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                tabChip("Details", 0)
                tabChip("People", 1)
                tabChip("Albums", 2)
                tabChip("Feedback", 3)
                tabChip("Updates", 4)
            }
        }
    }

    private func tabChip(_ title: String, _ index: Int) -> some View {
        SwoloChip(title, selected: tab == index) {
            tab = index
        }
    }

    private func header(_ event: CommunityEvent) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 6) {
                Text(event.activity?.name ?? "Activity").swoloEyebrow()
                Text(event.title)
                    .swoloDisplay(32)
                    .foregroundStyle(SwoloPalette.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            }

            HStack(spacing: 8) {
                SwoloChip(
                    event.visibility?.replacingOccurrences(of: "_", with: " ").capitalized ?? "Event"
                )
                if let policy = event.joinPolicy {
                    SwoloChip(policy.replacingOccurrences(of: "_", with: " ").capitalized)
                }
                if event.beginnerFriendly == true {
                    SwoloChip("Beginner friendly", systemImage: "leaf")
                }
                if event.allAbilitiesWelcome == true {
                    SwoloChip("All abilities welcome", systemImage: "figure.roll")
                }
            }

            if event.isCancelled {
                SwoloNotice(
                    "Cancelled: \(event.cancelledReason ?? "No reason given")",
                    isError: true
                )
            }

            SwoloCard {
                Text("\(event.startsAt) · \(event.timezone ?? "local time")")
                    .font(SwoloType.headline)
                    .foregroundStyle(SwoloPalette.textPrimary)
                if let duration = event.durationMinutes {
                    Text("\(duration) minutes")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
                Label(event.locationLabel, systemImage: "mappin.and.ellipse")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
                HStack(alignment: .top, spacing: 22) {
                    SwoloStat(
                        value: "\(event.goingCount)",
                        label: event.capacity.map { "going of \($0)" } ?? "going"
                    )
                    if (event.waitlistCount ?? 0) > 0 {
                        SwoloStat(value: "\(event.waitlistCount ?? 0)", label: "waiting")
                    }
                    if let price = event.price {
                        SwoloStat(value: price.label, label: "price")
                    }
                    Spacer(minLength: 0)
                }
            }

            if let organiser = event.organiser {
                Text("Organiser: \(organiser.displayName)@\(organiser.username)")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
            }
            if let note = event.organiserContactNote {
                Text(note)
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textTertiary)
            }
            if let club = event.club {
                Text("Club: \(club.name)")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
            }
            if let crew = event.crew {
                Text("Crew: \(crew.name)")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
            }

            rsvpControls(event)
        }
    }

    @ViewBuilder
    private func rsvpControls(_ event: CommunityEvent) -> some View {
        if !event.isCancelled {
            SwoloCard {
                if let state = event.viewerRsvpState {
                    Text("Your RSVP: \(state.replacingOccurrences(of: "_", with: " "))")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
                if let position = event.viewerWaitlistPosition {
                    Text("Waitlist position: \(position)")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
                if let attendance = event.viewerAttendanceState {
                    Text("Attendance: \(attendance.replacingOccurrences(of: "_", with: " "))")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
                if event.viewerRsvpState == "requested" {
                    SwoloNotice(
                        "Join request waiting for the organiser",
                        isError: false
                    )
                }
                if let position = event.viewerWaitlistPosition {
                    SwoloNotice("You are number \(position) on the waitlist")
                }
                if event.viewerRsvpState == "pending_payment" || model.pendingOrderId != nil {
                    SwoloNotice(
                        "A place is held while payment is pending. It is released if payment does not complete."
                    )
                    SwoloChip(
                        model.paying ? "Paying…" : "Complete payment",
                        systemImage: "creditcard",
                        selected: true
                    ) {
                        Task { await model.payPendingPlace() }
                    }
                    .disabled(model.paying)
                }
            }

            SwoloCard {
                if event.joinPolicy == "invite_only" && event.viewerRsvpState == nil {
                    HStack(spacing: 8) {
                        SwoloChip("Accept invitation", selected: true) {
                            Task { await model.respondToInvitation(accept: true) }
                        }
                        SwoloChip("Decline") {
                            Task { await model.respondToInvitation(accept: false) }
                        }
                        Spacer(minLength: 0)
                    }
                } else if event.viewerWaitlistPosition != nil {
                    EmptyView()
                } else if event.isFull && event.viewerRsvpState != "going" {
                    SwoloPrimaryButton("Join waitlist") {
                        Task { await model.joinWaitlist() }
                    }
                } else {
                    HStack(spacing: 8) {
                        SwoloChip(
                            event.joinPolicy == "request" ? "Request to join" : "Going",
                            selected: true
                        ) {
                            Task { await model.rsvp("going") }
                        }
                        SwoloChip("Interested") {
                            Task { await model.rsvp("interested") }
                        }
                        Spacer(minLength: 0)
                    }
                }

                if event.allowMaybe == true && event.viewerWaitlistPosition == nil {
                    HStack(spacing: 8) {
                        SwoloChip("Maybe") {
                            Task { await model.rsvp("maybe") }
                        }
                        Spacer(minLength: 0)
                    }
                }
                if event.viewerRsvpState != nil {
                    HStack(spacing: 8) {
                        SwoloChip("Not going") {
                            Task { await model.rsvp("not_going") }
                        }
                        SwoloChip("Withdraw") {
                            Task { await model.withdraw() }
                        }
                        Spacer(minLength: 0)
                    }
                }
                if event.viewerWaitlistPosition != nil {
                    HStack(spacing: 8) {
                        SwoloChip("Leave waitlist") {
                            Task { await model.leaveWaitlist() }
                        }
                        Spacer(minLength: 0)
                    }
                }
                if event.viewerRsvpState == "going" {
                    SwoloSecondaryButton("Confirm attendance") {
                        Task { await model.confirmAttendance() }
                    }
                    Text(
                        "An RSVP is not proof of attendance. Confirming records your intent; organisers record actual attendance."
                    )
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textTertiary)
                }
                Toggle(
                    "Show me in the participant list",
                    isOn: Binding(
                        get: { model.visibleToOthers },
                        set: { value in Task { await model.setVisibility(visible: value) } }
                    )
                )
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)
                .tint(SwoloPalette.accent)
            }
        }
    }

    @ViewBuilder
    private func details(_ event: CommunityEvent) -> some View {
        SwoloCard {
            if let description = event.description {
                Text(description)
                    .font(SwoloType.body)
                    .foregroundStyle(SwoloPalette.textPrimary)
            }
            if let welcome = event.welcomeMessage, !welcome.isEmpty {
                Text(welcome)
                    .font(SwoloType.caption)
                    .italic()
                    .foregroundStyle(SwoloPalette.textSecondary)
            }
            detailRow("Experience", event.level?.replacingOccurrences(of: "_", with: " "))
            detailRow("Intensity", event.intensity)
            detailRow("Equipment", event.equipment)
            detailRow("Accessibility", event.accessibilityNotes)
            if event.accessibilityVerified == true {
                Label("Accessibility details verified", systemImage: "checkmark.seal")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.accent)
            }
            detailRow("Cancellation policy", event.cancellationPolicy)
            detailRow("Emergency contact", event.emergencyContactNote)
        }

        if event.price != nil || event.meetingPoint != nil || event.recap != nil {
            SwoloCard {
                if let price = event.price {
                    detailRow("Price", price.label)
                }
                if let points = event.meetingPoint {
                    Text(String(format: "Meeting point: %.4f, %.4f", points.latitude, points.longitude))
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                    Text("Coordinates are approximate until the organiser shares a precise meeting point.")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textTertiary)
                }
                if let recap = event.recap, !recap.isEmpty {
                    Divider().overlay(SwoloPalette.hairline)
                    Text("Recap")
                        .font(SwoloType.headline)
                        .foregroundStyle(SwoloPalette.textPrimary)
                    Text(recap)
                        .font(SwoloType.body)
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
            }
        }

        SwoloCard {
            SwoloSectionHeader("Organiser tools")
            Text("These actions are checked against your event role by the server.")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
            HStack(spacing: 8) {
                SwoloChip("Attendance ledger") { Task { await model.loadAttendance() } }
                SwoloChip("Publish recap") { showRecap = true }
                SwoloChip("Invite") { showInvite = true }
                Spacer(minLength: 0)
            }
            HStack(spacing: 8) {
                SwoloChip("Accept join request") { showAcceptRequest = true }
                SwoloChip("Reject join request") { showRejectRequest = true }
                Spacer(minLength: 0)
            }
            if let series = event.seriesId {
                SwoloChip("Manage recurring series \(series.uuidString.prefix(8))…") {
                    Task { await model.loadSeries() }
                }
            }
            if event.joinPolicy == "invite_only" {
                HStack(spacing: 8) {
                    SwoloChip("Accept invitation", selected: true) {
                        Task { await model.respondToInvitation(accept: true) }
                    }
                    SwoloChip("Decline invitation") {
                        Task { await model.respondToInvitation(accept: false) }
                    }
                    Spacer(minLength: 0)
                }
            }
        }
    }

    @ViewBuilder
    private func detailRow(_ label: String, _ value: String?) -> some View {
        if let value, !value.isEmpty {
            VStack(alignment: .leading, spacing: 2) {
                Text(label).swoloEyebrow()
                Text(value)
                    .font(SwoloType.body)
                    .foregroundStyle(SwoloPalette.textPrimary)
            }
        }
    }

    @ViewBuilder
    private func people(_ event: CommunityEvent) -> some View {
        SwoloCard {
            HStack {
                SwoloSectionHeader("Participants")
                Button("Load") { Task { await model.loadAttendance() } }
                    .font(SwoloType.callout)
                    .foregroundStyle(SwoloPalette.accent)
            }
            if let attendance = model.attendance {
                HStack(alignment: .top, spacing: 18) {
                    SwoloStat(value: "\(attendance.summary.going)", label: "going")
                    SwoloStat(value: "\(attendance.summary.confirmed)", label: "confirmed")
                    SwoloStat(value: "\(attendance.summary.checkedIn)", label: "checked in")
                    SwoloStat(value: "\(attendance.summary.noShow)", label: "no-show")
                    SwoloStat(value: "\(attendance.summary.cancelled)", label: "cancelled")
                }
                Text("RSVP and attendance are separate records. No-show is never inferred from an RSVP.")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textTertiary)
                ForEach(attendance.data) { record in
                    HStack {
                        VStack(alignment: .leading) {
                            Text(record.user?.displayName ?? "Member")
                                .font(SwoloType.headline)
                                .foregroundStyle(SwoloPalette.textPrimary)
                            Text(record.state.replacingOccurrences(of: "_", with: " ").capitalized)
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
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
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                    }
                    .padding(.vertical, 3)
                }
            }
            if !model.participants.isEmpty {
                Divider().overlay(SwoloPalette.hairline)
                SwoloSectionHeader("Visible participants")
                ForEach(model.participants) { participant in
                    HStack {
                        Text(participant.user?.displayName ?? "Member")
                            .font(SwoloType.body)
                            .foregroundStyle(SwoloPalette.textPrimary)
                        Spacer()
                        if participant.attendanceState != nil {
                            Text(participant.attendanceState ?? "")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                        }
                        if participant.user != nil {
                            Button("Connect") {
                                Task { await model.connectWith(participant) }
                            }
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.accent)
                        }
                    }
                }
            }
            if model.attendance == nil {
                Text(
                    "The organiser attendance ledger is protected. Loading it without permission returns a clear server error."
                )
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
            }
        }
    }

    @ViewBuilder
    private func albums(_ event: CommunityEvent) -> some View {
        SwoloCard {
            HStack {
                SwoloSectionHeader("Shared albums")
                Button("New album") { showAlbum = true }
                    .font(SwoloType.callout)
                    .foregroundStyle(SwoloPalette.accent)
            }
            if model.albums.isEmpty {
                Text("No shared photographs yet.")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textTertiary)
            }
            ForEach(model.albums) { album in
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text(album.title)
                            .font(SwoloType.headline)
                            .foregroundStyle(SwoloPalette.textPrimary)
                        Spacer()
                        Button("Add photo") {
                            photoAlbum = album
                            showPhotoPicker = true
                        }
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.accent)
                    }
                    if let description = album.description {
                        Text(description)
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                    }
                    Text("\(album.items?.count ?? 0) photos")
                        .swoloEyebrow()
                    ForEach(album.items ?? []) { item in
                        if let url = item.url, let imageURL = URL(string: url) {
                            AsyncImage(url: imageURL) { phase in
                                switch phase {
                                case .success(let image): image.resizable().scaledToFit()
                                default: EmptyView()
                                }
                            }
                            .frame(maxHeight: 180)
                            .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
                        } else {
                            Text("Photo pending processing")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textTertiary)
                        }
                    }
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(SwoloPalette.inkRaised, in: RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
            }
        }
    }

    @ViewBuilder
    private func feedback(_ event: CommunityEvent) -> some View {
        EventFeedbackView(model: model, summary: model.feedback)
    }

    private func updates(_ event: CommunityEvent) -> some View {
        SwoloCard {
            SwoloSectionHeader("Event changes")
            if model.changes.isEmpty {
                Text("No material changes recorded.")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textTertiary)
            }
            ForEach(model.changes) { change in
                VStack(alignment: .leading, spacing: 2) {
                    Text(change.reason ?? "Event updated")
                        .font(SwoloType.headline)
                        .foregroundStyle(SwoloPalette.textPrimary)
                    Text(change.createdAt ?? "")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textTertiary)
                    if let after = change.after {
                        Text(describe(after))
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                    }
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(SwoloPalette.inkRaised, in: RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
            }
            if !model.suggestions.isEmpty {
                Divider().overlay(SwoloPalette.hairline)
                SwoloSectionHeader("Related future activities")
                ForEach(model.suggestions) { suggestion in
                    Button {
                        Task { await model.openEvent(suggestion.id) }
                    } label: {
                        HStack {
                            VStack(alignment: .leading) {
                                Text(suggestion.title)
                                    .font(SwoloType.headline)
                                    .foregroundStyle(SwoloPalette.textPrimary)
                                Text("\(suggestion.startsAt) · \(suggestion.locationLabel)")
                                    .font(SwoloType.caption)
                                    .foregroundStyle(SwoloPalette.textSecondary)
                            }
                            Spacer()
                            Image(systemName: "chevron.right")
                                .foregroundStyle(SwoloPalette.textTertiary)
                        }
                        .padding(12)
                        .background(SwoloPalette.inkRaised, in: RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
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
        SwoloCard {
            SwoloSectionHeader("Participant feedback")
            if let summary {
                HStack(alignment: .top, spacing: 20) {
                    SwoloStat(
                        value: summary.average.map { String(format: "%.1f", $0) } ?? "—",
                        label: summary.average == nil ? "no ratings yet" : "average of 5"
                    )
                    SwoloStat(value: "\(summary.count)", label: "responses")
                    Spacer(minLength: 0)
                }
                ForEach(Array(summary.data.enumerated()), id: \.offset) { _, entry in
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\(entry.rating) / 5")
                            .font(SwoloType.label)
                            .foregroundStyle(SwoloPalette.accent)
                        if let text = entry.body {
                            Text(text)
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                        }
                    }
                    .padding(.vertical, 2)
                }
            } else {
                Text("No feedback loaded.")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textTertiary)
            }
            Divider().overlay(SwoloPalette.hairline)
            SwoloSectionHeader("Leave feedback")
            Stepper("Rating: \(rating)", value: $rating, in: 1...5)
                .font(SwoloType.body)
                .foregroundStyle(SwoloPalette.textPrimary)
                .tint(SwoloPalette.accent)
            TextField("What should others know?", text: $comment, axis: .vertical)
                .textFieldStyle(SwoloFieldStyle())
                .lineLimit(2...5)
            SwoloPrimaryButton("Submit feedback") {
                Task { await model.submitFeedback(rating: rating, body: comment) }
            }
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
            .swoloPlainSurface()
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
            .tint(SwoloPalette.accent)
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
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textTertiary)
            }
            .swoloPlainSurface()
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
            .tint(SwoloPalette.accent)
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
            .swoloPlainSurface()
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
            .tint(SwoloPalette.accent)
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
            .swoloPlainSurface()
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
            .tint(SwoloPalette.accent)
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
            .swoloPlainSurface()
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
            .tint(SwoloPalette.accent)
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
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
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
            .swoloPlainSurface()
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
            .tint(SwoloPalette.accent)
        }
    }
}
