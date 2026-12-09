import Foundation
import SwiftUI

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
                        VStack(alignment: .leading, spacing: 12) {
                            header(crew)
                            Picker("Crew section", selection: $tab) {
                                Text("Members").tag(0)
                                Text("Chat").tag(1)
                                Text("Availability").tag(2)
                                Text("Settings").tag(3)
                            }
                            .pickerStyle(.segmented)
                            switch tab {
                            case 0: members(crew)
                            case 1: chat
                            case 2: availability(crew)
                            default: settings(crew)
                            }
                        }
                        .padding()
                    }
                } else if model.detailLoading {
                    ProgressView()
                } else {
                    ContentUnavailableView("Crew unavailable", systemImage: "person.3")
                }
            }
            .navigationTitle(crew?.name ?? "Crew")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") {
                        model.closeCrew()
                        dismiss()
                    }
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

    private func header(_ crew: Crew) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(crew.name).font(.title2.bold())
            if let description = crew.description { Text(description) }
            HStack(spacing: 12) {
                Label(crew.activityName ?? "Activity", systemImage: "figure.run")
                Label("\(crew.memberCount) members", systemImage: "person.3")
                if let events = crew.eventCount {
                    Label("\(events) sessions", systemImage: "calendar")
                }
            }
            .font(.caption)
            .foregroundStyle(.secondary)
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
                .buttonStyle(.borderedProminent)
                .disabled(model.busy || crew.joinPolicy == "invite_only")
            }
        }
        .padding()
        .background(Color.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 14))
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
                Text("No members to show.").foregroundStyle(.secondary)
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
                Text("No crew channels available.").foregroundStyle(.secondary)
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
                    .background(Color.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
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
                Text("No recurring availability set.").foregroundStyle(.secondary)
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
                            .textFieldStyle(.roundedBorder)
                            .keyboardType(.numbersAndPunctuation)
                            Text("to")
                            TextField(
                                "20:00",
                                text: $model.availability[index].endLocalTime
                            )
                            .textFieldStyle(.roundedBorder)
                            .keyboardType(.numbersAndPunctuation)
                        }
                        TextField("Time zone", text: $model.availability[index].timezone)
                            .textFieldStyle(.roundedBorder)
                            .font(.caption)
                        HStack {
                            TextField("Note (optional)", text: Binding(
                                get: { model.availability[index].note ?? "" },
                                set: { model.availability[index].note = $0.isEmpty ? nil : $0 }
                            ))
                            .textFieldStyle(.roundedBorder)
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
                .background(Color.secondary.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
            }
            if crew.isLeader {
                Button("Save availability") {
                    Task { await model.saveAvailability() }
                }
                .buttonStyle(.borderedProminent)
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
            Text("Crew settings").font(.headline)
            TextField("Name", text: $name).textFieldStyle(.roundedBorder)
            TextField("Description", text: $description, axis: .vertical)
                .textFieldStyle(.roundedBorder)
                .lineLimit(2...5)
            Picker("Joining", selection: $joinPolicy) {
                Text("Request to join").tag("request")
                Text("Invitation only").tag("invite_only")
            }
            TextField("Welcome message", text: $welcome, axis: .vertical)
                .textFieldStyle(.roundedBorder)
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
            .buttonStyle(.borderedProminent)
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
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            .navigationTitle("Invite to crew")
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
