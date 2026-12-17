import Foundation
import SwiftUI
import SwoloUI

struct CrewDetailView: View {
    @ObservedObject var model: CommunitiesModel
    let crewID: UUID
    @Environment(\.dismiss) private var dismiss
    @State private var tab = 0
    @State private var showInvite = false
    @State private var showLeave = false

    private var crew: Crew? {
        model.selectedCrew?.id == crewID ? model.selectedCrew : nil
    }

    var body: some View {
        NavigationStack {
            Group {
                if let crew {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 14) {
                            header(crew)
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 8) {
                                    crewTabChip("Members", 0)
                                    crewTabChip("Chat", 1)
                                    crewTabChip("Availability", 2)
                                    crewTabChip("Settings", 3)
                                }
                            }
                            switch tab {
                            case 0: members(crew)
                            case 1: chat
                            case 2: availability(crew)
                            default: settings(crew)
                            }
                        }
                        .padding(SwoloMetrics.screenPadding)
                    }
                } else if model.detailLoading {
                    SwoloLoading()
                } else {
                    ContentUnavailableView("Crew unavailable", systemImage: "person.3")
                }
            }
            .swoloCanvas()
            .navigationTitle(crew?.name ?? "Crew")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") {
                        model.closeCrew()
                        dismiss()
                    }
                }
                ToolbarItem(placement: .primaryAction) {
                    Button {
                        guard let crew else { return }
                        NotificationCenter.default.post(
                            name: .swoloReport,
                            object: SwoloReportLink(
                                targetType: "crew",
                                targetId: crew.id.uuidString.lowercased(),
                                label: "Crew: \(crew.name)"
                            )
                        )
                    } label: {
                        Image(systemName: "flag")
                    }
                    .accessibilityLabel("Report crew")
                    .disabled(crew == nil)
                }
            }
            .task(id: crewID) { await model.openCrew(crewID) }
            .sheet(isPresented: $showInvite) {
                InviteCrewMemberView { userID in
                    await model.inviteToCrew(userID: userID)
                }
            }
            .confirmationDialog(
                "Leave this crew?",
                isPresented: $showLeave,
                titleVisibility: .visible
            ) {
                Button("Leave crew", role: .destructive) {
                    Task { await model.leaveSelectedCrew(); dismiss() }
                }
            }
        }
    }

    private func crewTabChip(_ title: String, _ index: Int) -> some View {
        SwoloChip(title, selected: tab == index) { tab = index }
    }

    private func header(_ crew: Crew) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(crew.name)
                .swoloDisplay(30)
                .foregroundStyle(SwoloPalette.textPrimary)
                .fixedSize(horizontal: false, vertical: true)
            if let description = crew.description {
                Text(description)
                    .font(SwoloType.body)
                    .foregroundStyle(SwoloPalette.textSecondary)
            }
            HStack(alignment: .bottom, spacing: 18) {
                SwoloStat(value: "\(crew.memberCount)", label: "members")
                if let events = crew.eventCount {
                    SwoloStat(value: "\(events)", label: "sessions")
                }
                Spacer(minLength: 0)
                Label(crew.activityName ?? "Activity", systemImage: "figure.run")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
            }
            if crew.beginnerFriendly == true {
                Label("Beginner friendly", systemImage: "leaf").font(.caption)
            }
            if crew.allAbilitiesWelcome == true {
                Label("All abilities welcome", systemImage: "figure.roll").font(.caption)
            }
            if let welcome = crew.welcomeMessage, !welcome.isEmpty {
                Text(welcome).font(.footnote).italic()
            }
            if crew.isMember {
                HStack {
                    Label(crew.isLeader ? "You lead this crew" : "Member", systemImage: "checkmark.circle.fill")
                        .font(.footnote)
                    Spacer()
                    if crew.isLeader {
                        Button {
                            showInvite = true
                        } label: {
                            Label("Invite", systemImage: "person.badge.plus")
                        }
                    } else {
                        Button("Leave", role: .destructive) { showLeave = true }
                    }
                }
            } else if crew.viewerStatus == "requested" {
                Label("Crew request pending", systemImage: "clock").font(.footnote)
            } else {
                Button {
                    Task { await model.joinSelectedCrew() }
                } label: {
                    Text(crew.joinPolicy == "invite_only" ? "Invitation only" : "Ask to join crew")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent).tint(SwoloPalette.paper).foregroundStyle(SwoloPalette.ink)
                .disabled(model.busy || crew.joinPolicy == "invite_only")
            }
        }
        .padding(SwoloMetrics.cardPadding)
        .swoloCardSurface()
    }

    @ViewBuilder
    private func members(_ crew: Crew) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Members").font(.headline)
                Spacer()
                if crew.isLeader {
                    Button("Invite") { showInvite = true }
                }
            }
            if crew.isLeader && !model.crewRequests.isEmpty {
                Text("Requests").font(.subheadline.bold())
                ForEach(model.crewRequests) { request in
                    HStack {
                        VStack(alignment: .leading) {
                            Text(request.user?.displayName ?? "Member").font(.subheadline.bold())
                            Text("@\(request.user?.username ?? "member")")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                        Button("Accept") {
                            Task { await model.respondToCrewRequest(request, accept: true) }
                        }
                        Button("Reject", role: .destructive) {
                            Task { await model.respondToCrewRequest(request, accept: false) }
                        }
                    }
                    .font(.footnote)
                }
                Divider()
            }
            ForEach(model.crewMembers) { member in
                HStack {
                    VStack(alignment: .leading) {
                        Text(member.user?.displayName ?? "Member").font(.subheadline.bold())
                        Text("@\(member.user?.username ?? "member") · \(member.role)")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    if crew.isLeader, let user = member.user, user.userId != crew.createdBy {
                        Button("Remove", role: .destructive) {
                            Task { await model.removeCrewMember(member) }
                        }
                        .font(.footnote)
                    }
                }
                .padding(.vertical, 2)
            }
            if model.crewMembers.isEmpty {
                SwoloEmptyState(
                    "No members yet",
                    message: "Invite people from your connections.",
                    systemImage: "person.2"
                )
            }
        }
    }

    private var chat: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Crew chat").font(.headline)
            Text("Only active crew members can read or post. Access is checked by the server.")
                .font(.footnote)
                .foregroundStyle(.secondary)
            if model.crewChannels.isEmpty {
                SwoloEmptyState(
                    "No channels yet",
                    message: "A channel appears when the crew creates one.",
                    systemImage: "number"
                )
            }
            ForEach(model.crewChannels) { channel in
                Button {
                    Task { await model.openCrewChannel(channel) }
                } label: {
                    HStack {
                        Image(systemName: "bubble.left.and.bubble.right")
                        VStack(alignment: .leading) {
                            Text(channel.name).font(.subheadline.bold())
                            if let description = channel.description {
                                Text(description).font(.caption).foregroundStyle(.secondary)
                            }
                        }
                        Spacer()
                        Image(systemName: "chevron.right")
                    }
                    .padding()
                    .swoloCardSurface(cornerRadius: SwoloRadius.control)
                }
                .buttonStyle(.plain)
            }
        }
    }

    @ViewBuilder
    private func availability(_ crew: Crew) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Recurring availability").font(.headline)
                Spacer()
                if crew.isLeader {
                    Button("Add") { model.addAvailabilityWindow() }
                }
            }
            Text("These windows help the crew find shared session times. Times use each window's time zone.")
                .font(.footnote)
                .foregroundStyle(.secondary)

            if model.availability.isEmpty {
                SwoloEmptyState(
                    "No availability yet",
                    message: "Add a window so the crew knows when you usually train.",
                    systemImage: "clock"
                )
            }

            ForEach(model.availability.indices, id: \.self) { index in
                VStack(alignment: .leading, spacing: 6) {
                    if crew.isLeader {
                        Picker("Day", selection: $model.availability[index].weekday) {
                            ForEach(Array(communityWeekdays.enumerated()), id: \.offset) { offset, day in
                                Text(day).tag(offset)
                            }
                        }
                        HStack {
                            TextField(
                                "18:00",
                                text: $model.availability[index].startLocalTime
                            )
                            .textFieldStyle(SwoloFieldStyle())
                            .keyboardType(.numbersAndPunctuation)
                            Text("to")
                            TextField(
                                "20:00",
                                text: $model.availability[index].endLocalTime
                            )
                            .textFieldStyle(SwoloFieldStyle())
                            .keyboardType(.numbersAndPunctuation)
                        }
                        TextField("Time zone", text: $model.availability[index].timezone)
                            .textFieldStyle(SwoloFieldStyle())
                            .font(.caption)
                        HStack {
                            TextField("Note (optional)", text: Binding(
                                get: { model.availability[index].note ?? "" },
                                set: { model.availability[index].note = $0.isEmpty ? nil : $0 }
                            ))
                            .textFieldStyle(SwoloFieldStyle())
                            Button("Remove", role: .destructive) {
                                model.removeAvailability(at: index)
                            }
                        }
                    } else {
                        Text(
                            "\(communityWeekdays[safe: model.availability[index].weekday] ?? "Day") · " +
                                "\(model.availability[index].startLocalTime)–\(model.availability[index].endLocalTime) " +
                                "\(model.availability[index].timezone)"
                        )
                        if let note = model.availability[index].note { Text(note).font(.caption) }
                    }
                }
                .padding()
                .swoloCardSurface(cornerRadius: SwoloRadius.control)
            }
            if crew.isLeader {
                Button("Save availability") {
                    Task { await model.saveAvailability() }
                }
                .buttonStyle(.borderedProminent).tint(SwoloPalette.paper).foregroundStyle(SwoloPalette.ink)
                .disabled(model.busy)
            }
        }
    }

    @ViewBuilder
    private func settings(_ crew: Crew) -> some View {
        if crew.isLeader {
            CrewSettingsForm(model: model, crew: crew)
        } else {
            VStack(alignment: .leading, spacing: 8) {
                Text("Crew settings").font(.headline)
                Text("Only the crew leader can edit the crew, invitations and recurring availability.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                Text("Joining policy: \(crew.joinPolicy.replacingOccurrences(of: "_", with: " "))")
                if let club = crew.clubId {
                    Text("Club: \(club.uuidString)").font(.caption)
                }
            }
        }
    }
}

private struct CrewSettingsForm: View {
    @ObservedObject var model: CommunitiesModel
    let crew: Crew
    @State private var name: String
    @State private var description: String
    @State private var joinPolicy: String
    @State private var welcome: String
    @State private var beginnerFriendly: Bool
    @State private var allAbilities: Bool

    init(model: CommunitiesModel, crew: Crew) {
        self.model = model
        self.crew = crew
        _name = State(initialValue: crew.name)
        _description = State(initialValue: crew.description ?? "")
        _joinPolicy = State(initialValue: crew.joinPolicy)
        _welcome = State(initialValue: crew.welcomeMessage ?? "")
        _beginnerFriendly = State(initialValue: crew.beginnerFriendly ?? false)
        _allAbilities = State(initialValue: crew.allAbilitiesWelcome ?? false)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Crew settings")
                .font(SwoloType.title)
                .foregroundStyle(SwoloPalette.textPrimary)
            TextField("Name", text: $name).textFieldStyle(SwoloFieldStyle())
            TextField("Description", text: $description, axis: .vertical)
                .textFieldStyle(SwoloFieldStyle())
                .lineLimit(2...5)
            Picker("Joining", selection: $joinPolicy) {
                Text("Request to join").tag("request")
                Text("Invitation only").tag("invite_only")
            }
            TextField("Welcome message", text: $welcome, axis: .vertical)
                .textFieldStyle(SwoloFieldStyle())
            Toggle("Beginner friendly", isOn: $beginnerFriendly)
            Toggle("All abilities welcome", isOn: $allAbilities)
            Button("Save crew") {
                Task {
                    await model.updateSelectedCrew(
                        name: name,
                        description: description,
                        joinPolicy: joinPolicy,
                        welcome: welcome,
                        beginnerFriendly: beginnerFriendly,
                        allAbilities: allAbilities
                    )
                }
            }
            .buttonStyle(.borderedProminent).tint(SwoloPalette.paper).foregroundStyle(SwoloPalette.ink)
        }
    }
}

struct InviteCrewMemberView: View {
    let onInvite: (UUID) async -> Bool
    @Environment(\.dismiss) private var dismiss
    @State private var userID = ""
    @State private var busy = false

    var body: some View {
        NavigationStack {
            Form {
                TextField("Member user ID", text: $userID)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                Text("The invitation is only for this crew. The backend checks that you lead the crew.")
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
            }
            .swoloPlainSurface()
            .navigationTitle("Invite to crew")
            .background(SwoloPalette.ink)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Invite") {
                        guard let id = UUID(uuidString: userID.trimmingCharacters(in: .whitespaces)) else { return }
                        Task {
                            busy = true
                            let sent = await onInvite(id)
                            busy = false
                            if sent { dismiss() }
                        }
                    }
                    .disabled(busy || UUID(uuidString: userID.trimmingCharacters(in: .whitespaces)) == nil)
                }
            }
        }
    }
}

private extension Array {
    subscript(safe index: Index) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}
