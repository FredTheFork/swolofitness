import SwoloSession
import SwiftUI
import SwoloUI

public struct DiscoverView: View {
    @StateObject private var model: DiscoverModel

    public init(baseURL: URL, session: SessionManager, clientVersion: String) {
        _model = StateObject(
            wrappedValue: DiscoverModel(
                baseURL: baseURL,
                session: session,
                clientVersion: clientVersion
            )
        )
    }

    public var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                sectionPicker
                if model.loading {
                    ProgressView().padding(4)
                }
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
                content
            }
            .navigationTitle("Discover")
            .task { await model.load() }
            .sheet(item: $model.inviteTarget) { target in
                InviteSheet(model: model, target: target)
            }
            .sheet(isPresented: $model.sharedPresented) {
                sharedContextView
            }
        }
    }

    @ViewBuilder
    private var sharedContextView: some View {
        NavigationStack {
            List {
                if let context = model.sharedContext {
                    Section("With \(model.sharedName)") {
                        Text("\(context.mutualConnectionCount) mutual connection\(context.mutualConnectionCount == 1 ? "" : "s")")
                        ForEach(Array(context.mutualConnections.prefix(5).enumerated()), id: \.offset) { _, member in
                            Text(member.displayName)
                        }
                    }
                    if !context.sharedClubs.isEmpty {
                        Section("Shared clubs") {
                            ForEach(Array(context.sharedClubs.enumerated()), id: \.offset) { _, club in
                                Text(club.name)
                            }
                        }
                    }
                    if !context.sharedVenues.isEmpty {
                        Section("Shared venues") {
                            ForEach(Array(context.sharedVenues.enumerated()), id: \.offset) { _, venue in
                                Text(venue.city.map { "\(venue.name) · \($0)" } ?? venue.name)
                            }
                        }
                    }
                    if context.mutualConnectionCount == 0 && context.sharedClubs.isEmpty && context.sharedVenues.isEmpty {
                        Text("No shared clubs, venues or connections yet.").foregroundStyle(.secondary)
                    }
                }
            }
            .navigationTitle("Shared context")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Close") { model.sharedPresented = false }
                }
            }
        }
    }

    private var sectionPicker: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                sectionButton("People", 0)
                sectionButton("Partner", 1)
                sectionButton("Groups", 2)
                sectionButton("Connections", 3)
                sectionButton("Invites", 4)
                sectionButton("Privacy", 5)
                sectionButton("Search", 6)
            }
            .padding(.horizontal)
            .padding(.vertical, 6)
        }
    }

    private func sectionButton(_ title: String, _ index: Int) -> some View {
        Button(title) {
            model.section = index
            if index == 3 { Task { await model.loadConnections() } }
            if index == 4 { Task { await model.loadInvitations() } }
        }
        .buttonStyle(.bordered)
        .tint(model.section == index ? .accentColor : .secondary)
    }

    @ViewBuilder
    private var content: some View {
        switch model.section {
        case 0: people
        case 1: partner
        case 2: groups
        case 3: connections
        case 4: invites
        case 5: privacy
        default: search
        }
    }

    private var search: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                Text(
                    "Search people, clubs, crews, events, activities, venues, trainers, posts and hashtags. Results respect blocks, privacy and age rules."
                )
                .font(.footnote)
                .foregroundStyle(.secondary)
                HStack {
                    TextField("Search SWOLO", text: $model.searchQuery)
                        .textFieldStyle(.roundedBorder)
                        .textInputAutocapitalization(.never)
                        .onSubmit { Task { await model.runSearch() } }
                    Button("Search") {
                        Task { await model.runSearch() }
                    }
                    .buttonStyle(.borderedProminent)
                }
                TextField("Filter by city (optional)", text: $model.searchCity)
                    .textFieldStyle(.roundedBorder)
                    .onSubmit { Task { await model.runSearch() } }
                Picker("Availability", selection: $model.searchAvailability) {
                    Text("Any time").tag("any")
                    Text("Weekday morning").tag("weekday_morning")
                    Text("Weekday evening").tag("weekday_evening")
                    Text("Weekend").tag("weekend")
                }
                .pickerStyle(.menu)
                Picker("Sort", selection: $model.searchSort) {
                    Text("Relevance").tag("relevance")
                    Text("Distance").tag("distance")
                    Text("Newest").tag("newest")
                    Text("Popular").tag("popular")
                }
                .pickerStyle(.menu)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(
                            ["all", "people", "clubs", "crews", "events", "venues", "trainers", "posts", "hashtags"],
                            id: \.self
                        ) { type in
                            Button(type.capitalized) {
                                model.searchType = type
                                Task { await model.runSearch() }
                            }
                            .buttonStyle(.bordered)
                            .tint(model.searchType == type ? .accentColor : .secondary)
                        }
                    }
                }
                if !model.activityResults.isEmpty {
                    Text("Matching activities").font(.headline)
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) {
                            ForEach(model.activityResults.prefix(12)) { activity in
                                Button(activity.name) {
                                    model.searchActivityID =
                                        model.searchActivityID == activity.id ? nil : activity.id
                                    Task { await model.runSearch() }
                                }
                                .buttonStyle(.bordered)
                                .tint(model.searchActivityID == activity.id ? .accentColor : .secondary)
                            }
                        }
                    }
                }
                ForEach(model.searchResults) { item in
                    VStack(alignment: .leading, spacing: 4) {
                        Text("\(item.type.capitalized) · \(item.title)")
                            .font(.headline)
                        if let subtitle = item.subtitle, !subtitle.isEmpty {
                            Text(subtitle).font(.footnote)
                        }
                        let place = [item.city, item.countryCode].compactMap { $0 }.joined(separator: ", ")
                        if !place.isEmpty { Text(place).font(.caption) }
                        if let distance = item.distanceKm {
                            Text(String(format: "%.1f km away", distance)).font(.caption)
                        }
                        if let startsAt = item.startsAt {
                            Text("Starts \(SwoloFormatting.dateTime(startsAt))").font(.caption)
                        }
                        Text(item.deepLink).font(.caption2).foregroundStyle(.secondary)
                        if let profile = item.profile {
                            HStack {
                                Button("Invite") { model.inviteTarget = profile }
                                    .buttonStyle(.bordered)
                                Button("Block") {
                                    Task { await model.block(profile.userId) }
                                }
                                .buttonStyle(.bordered)
                            }
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(10)
                    .background(.quaternary, in: RoundedRectangle(cornerRadius: 10))
                }
                if model.searchResults.isEmpty && !model.searchQuery.isEmpty {
                    Text("No results. Try a different word or category.")
                        .foregroundStyle(.secondary)
                }
                Button("Refresh search") {
                    Task { await model.runSearch() }
                }
                .buttonStyle(.bordered)
            }
            .padding()
        }
    }

    private var people: some View {
        ScrollView {
            LazyVStack(spacing: 10) {
                Text(
                    "Recommendations combine shared activities, venues, clubs, availability and coarse area. " +
                        "The score and explanation are calculated by the server."
                )
                .font(.footnote)
                .foregroundStyle(.secondary)

                if model.isHiddenFromMatching {
                    Label(
                        "You are hidden from matching. Change this under Privacy if you want to appear.",
                        systemImage: "eye.slash"
                    )
                    .font(.footnote)
                    .foregroundStyle(.red)
                }

                if model.recommendations.isEmpty {
                    Text("No compatible people yet. Add activity interests, availability and a saved venue.")
                        .foregroundStyle(.secondary)
                        .padding()
                }

                ForEach(model.recommendations) { recommendation in
                    recommendationCard(recommendation)
                }

                Button("Refresh recommendations") {
                    Task { await model.loadPeople() }
                }
                .padding()
            }
            .padding()
        }
    }

    private func recommendationCard(_ recommendation: Recommendation) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                VStack(alignment: .leading) {
                    Text(recommendation.profile.displayName).font(.headline)
                    Text("@\(recommendation.profile.username)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                Text("\(Int(recommendation.score * 100))% match")
                    .font(.subheadline.bold())
            }
            if recommendation.profile.verifiedProfessional == true {
                Label("Verified professional", systemImage: "checkmark.seal.fill")
                    .font(.caption)
            }
            ForEach(recommendation.reasons, id: \.self) { reason in
                Text("• \(reason)").font(.footnote)
            }
            HStack {
                Button(
                    model.following.contains(recommendation.profile.userId)
                        ? "Unfollow"
                        : model.pendingFollows.contains(recommendation.profile.userId)
                            ? "Requested"
                            : "Follow"
                ) {
                    Task { await model.toggleFollow(recommendation.profile.userId) }
                }
                .disabled(model.pendingFollows.contains(recommendation.profile.userId))
                Button("Connect") {
                    Task { await model.connect(recommendation.profile.userId) }
                }
                Button("Invite") {
                    model.inviteTarget = recommendation.profile
                }
                Spacer()
                Button("Not for me", role: .destructive) {
                    Task { await model.dismiss(recommendation) }
                }
            }
            .font(.footnote)
            HStack {
                Button("Mute") {
                    Task { await model.mute(recommendation.profile.userId) }
                }
                Button("Block", role: .destructive) {
                    Task { await model.block(recommendation.profile.userId) }
                }
            }
            .font(.footnote)
        }
        .padding()
        .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
    }

    private var partner: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                Text("Find a partner for a specific activity, venue, date and level.")
                    .font(.footnote)
                activityMenu
                TextField("Venue ID (optional)", text: $model.venueID)
                    .textFieldStyle(.roundedBorder)
                TextField("Start time, ISO-8601 UTC (e.g. 2026-12-11T18:00:00Z)", text: $model.startsAt)
                    .textFieldStyle(.roundedBorder)
                levelMenu
                Button("Find compatible people") {
                    Task { await model.searchPartner() }
                }
                .buttonStyle(.borderedProminent)
                Divider()
                ForEach(model.partnerResults) { result in
                    recommendationCard(result)
                }
            }
            .padding()
        }
    }

    private var groups: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                Text("Small groups of three to eight people. Every member passes the same block, age and privacy rules.")
                    .font(.footnote)
                activityMenu
                TextField("Venue ID (optional)", text: $model.venueID)
                    .textFieldStyle(.roundedBorder)
                TextField("Start time, ISO-8601 UTC (optional)", text: $model.startsAt)
                    .textFieldStyle(.roundedBorder)
                Stepper("Group size: \(model.groupSize)", value: $model.groupSize, in: 3...8)
                Button("Find a group") {
                    Task { await model.findGroups() }
                }
                .buttonStyle(.borderedProminent)
                Divider()
                ForEach(model.groups) { group in
                    VStack(alignment: .leading, spacing: 4) {
                        Text("\(group.activity.name) · \(Int(group.score * 100))% group fit")
                            .font(.headline)
                        ForEach(group.reasons, id: \.self) {
                            Text("• \($0)").font(.footnote)
                        }
                        Text(group.members.map(\.displayName).joined(separator: ", "))
                            .font(.subheadline)
                    }
                    .padding()
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
                }
            }
            .padding()
        }
    }

    private var connections: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                Text("Connections are mutual. Follows are one-way. Blocked members never appear in matching or requests.")
                    .font(.footnote)
                Picker("Direction", selection: Binding(
                    get: { model.connectionDirection },
                    set: { value in Task { await model.setConnectionDirection(value) } }
                )) {
                    Text("Incoming").tag("incoming")
                    Text("Outgoing").tag("outgoing")
                }
                .pickerStyle(.segmented)

                if !model.followRequests.isEmpty {
                    Text("Follow requests").font(.headline)
                    ForEach(model.followRequests) { request in
                        HStack {
                            VStack(alignment: .leading) {
                                Text(request.requester.displayName).font(.headline)
                                Text("@\(request.requester.username)")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Button("Accept") {
                                Task { await model.respondFollowRequest(request, accept: true) }
                            }
                            Button("Decline", role: .destructive) {
                                Task { await model.respondFollowRequest(request, accept: false) }
                            }
                        }
                        .font(.footnote)
                    }
                    Divider()
                }
                if model.connectionRequests.isEmpty {
                    Text("No connection requests.").foregroundStyle(.secondary)
                }
                ForEach(model.connectionRequests) { request in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(request.profile?.displayName ?? "Member").font(.headline)
                        if let username = request.profile?.username {
                            Text("@\(username)").font(.caption).foregroundStyle(.secondary)
                        }
                        if let message = request.message, !message.isEmpty { Text(message) }
                        Text("Status: \(request.status)").font(.caption).foregroundStyle(.secondary)
                        if request.status == "pending" && model.connectionDirection == "incoming" {
                            HStack {
                                Button("Accept") {
                                    Task { await model.respondConnectionRequest(request, accept: true) }
                                }
                                Button("Decline", role: .destructive) {
                                    Task { await model.respondConnectionRequest(request, accept: false) }
                                }
                            }
                            .font(.footnote)
                        }
                    }
                    .padding()
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
                }

                Divider()
                Text("Your connections").font(.headline)
                if model.connections.isEmpty {
                    Text("No connections yet.").foregroundStyle(.secondary)
                }
                ForEach(Array(model.connections.enumerated()), id: \.offset) { _, connection in
                    if let profile = connection.profile {
                        HStack {
                            VStack(alignment: .leading) {
                                Text(profile.displayName).font(.headline)
                                Text("@\(profile.username)").font(.caption).foregroundStyle(.secondary)
                                Button("Shared context") {
                                    Task { await model.openSharedContext(userID: profile.userId, name: profile.displayName) }
                                }
                                .font(.caption)
                            }
                            Spacer()
                            Button("Remove", role: .destructive) {
                                Task { await model.removeConnection(profile.userId) }
                            }
                            .font(.footnote)
                        }
                    }
                }
                Button("Refresh connections") { Task { await model.loadConnections() } }
            }
            .padding()
        }
    }

    private var invites: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                Picker("Direction", selection: $model.invitationDirection) {
                    Text("Incoming").tag("incoming")
                    Text("Outgoing").tag("outgoing")
                }
                .pickerStyle(.segmented)
                .onChange(of: model.invitationDirection) {
                    Task { await model.loadInvitations() }
                }
                Button("Refresh") { Task { await model.loadInvitations() } }
                if model.invitations.isEmpty {
                    Text("No invitations yet.").foregroundStyle(.secondary)
                }
                ForEach(model.invitations) { invitation in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(invitation.counterpart?.displayName ?? "Member")
                            .font(.headline)
                        Text("\(invitation.activity.name) · \(invitation.startsAt)")
                            .font(.footnote)
                        if let note = invitation.note { Text(note).font(.footnote) }
                        Text("Status: \(invitation.status)")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        if invitation.status == "pending" {
                            HStack {
                                if model.invitationDirection == "incoming" {
                                    Button("Accept") {
                                        Task { await model.respond(invitation, accept: true) }
                                    }
                                    Button("Decline", role: .destructive) {
                                        Task { await model.respond(invitation, accept: false) }
                                    }
                                } else {
                                    Button("Withdraw", role: .destructive) {
                                        Task { await model.withdraw(invitation) }
                                    }
                                }
                            }
                            .font(.footnote)
                        }
                    }
                    .padding()
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
                }
            }
            .padding()
        }
    }

    private var privacy: some View {
        Form {
            Section("Discoverability") {
                Toggle(
                    "Appear in discovery",
                    isOn: Binding(
                        get: { model.privacy?.discoverable ?? false },
                        set: { value in Task { await model.setDiscoverable(value) } }
                    )
                )
                Text("When off, your profile is hidden from search and matching. Existing connections remain.")
                    .font(.caption)
                Toggle(
                    "Hide me from matching",
                    isOn: Binding(
                        get: { model.isHiddenFromMatching },
                        set: { value in Task { await model.setMatchingOptOut(value) } }
                    )
                )
                Text("When on, you are not ranked in anyone's recommendations. Existing connections can still invite you.")
                    .font(.caption)
            }

            Section("Home area") {
                TextField("Town or city", text: $model.city)
                HStack {
                    Button("Save area") { Task { await model.saveCity() } }
                    Button("Remove", role: .destructive) { Task { await model.clearCity() } }
                }
                Text("Only a town and a coarsened point are stored. Others see a distance band, never your coordinates.")
                    .font(.caption)
            }

            Section("Weekly availability") {
                Text("Set the windows when you are usually free. Times use your device time zone and are converted on the server for each date and DST change.")
                    .font(.caption)
                ForEach(model.availability.indices, id: \.self) { index in
                    VStack(alignment: .leading, spacing: 4) {
                        Menu(model.availability[index].weekday.capitalized) {
                            ForEach(
                                ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"],
                                id: \.self
                            ) { day in
                                Button(day.capitalized) {
                                    model.availability[index].weekday = day
                                }
                            }
                        }
                        HStack {
                            TextField(
                                "18:00",
                                text: Binding(
                                    get: { model.availability[index].startLocalTime },
                                    set: { model.availability[index].startLocalTime = $0 }
                                )
                            )
                            .keyboardType(.numbersAndPunctuation)
                            Text("to")
                            TextField(
                                "20:00",
                                text: Binding(
                                    get: { model.availability[index].endLocalTime },
                                    set: { model.availability[index].endLocalTime = $0 }
                                )
                            )
                            .keyboardType(.numbersAndPunctuation)
                        }
                        Button(
                            model.availability[index].kind == "override"
                                ? "Make recurring"
                                : "Make one-off"
                        ) {
                            if model.availability[index].kind == "override" {
                                model.availability[index].kind = "recurring"
                                model.availability[index].validFrom = nil
                                model.availability[index].validTo = nil
                            } else {
                                model.availability[index].kind = "override"
                            }
                        }
                        .font(.caption)
                        if model.availability[index].kind == "override" {
                            HStack {
                                TextField(
                                    "Valid from YYYY-MM-DD",
                                    text: Binding(
                                        get: { model.availability[index].validFrom ?? "" },
                                        set: { model.availability[index].validFrom = $0.isEmpty ? nil : $0 }
                                    )
                                )
                                .keyboardType(.numbersAndPunctuation)
                                TextField(
                                    "Valid to YYYY-MM-DD",
                                    text: Binding(
                                        get: { model.availability[index].validTo ?? "" },
                                        set: { model.availability[index].validTo = $0.isEmpty ? nil : $0 }
                                    )
                                )
                                .keyboardType(.numbersAndPunctuation)
                            }
                            .font(.caption)
                        }
                        Button("Remove window", role: .destructive) {
                            model.removeAvailability(at: index)
                        }
                        .font(.caption)
                    }
                }
                HStack {
                    Button("Add window") { model.addAvailability() }
                    Button("Save availability") { Task { await model.saveAvailability() } }
                        .buttonStyle(.borderedProminent)
                }
            }

            Section("Routine learning") {
                Text("Optional. Derived only from check-ins and events you explicitly created or attended. Minimum \(model.routine.sampleThreshold) samples. No background GPS.")
                    .font(.caption)
                Toggle(
                    "Enable routine learning",
                    isOn: Binding(
                        get: { model.routine.enabled },
                        set: { value in Task { await model.setRoutineEnabled(value) } }
                    )
                )
                Toggle(
                    "Use routine in matching",
                    isOn: Binding(
                        get: { model.routine.matchingEnabled },
                        set: { value in Task { await model.setRoutineMatching(value) } }
                    )
                )
                Toggle(
                    "Let connections see my routine",
                    isOn: Binding(
                        get: { model.routine.visibility == "connections" },
                        set: { value in Task { await model.setRoutineVisibility(connections: value) } }
                    )
                )
                Button("Reset derived routine", role: .destructive) {
                    Task { await model.resetRoutine() }
                }
                ForEach(model.routine.data) { signal in
                    HStack {
                        VStack(alignment: .leading) {
                            Text(signal.kind.replacingOccurrences(of: "_", with: " ").capitalized)
                            Text("\(signal.value) · \(signal.sampleSize) samples")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                        Button("Remove", role: .destructive) {
                            Task { await model.removeSignal(signal) }
                        }
                        .font(.caption)
                    }
                }
            }
        }
    }

    private var activityMenu: some View {
        Menu(model.selectedActivityName ?? "Choose activity") {
            ForEach(model.taxonomy) { activity in
                Button(activity.name) { model.activityID = activity.id }
            }
        }
    }

    private var levelMenu: some View {
        Menu("Level: \(model.level)") {
            ForEach(["any", "beginner", "intermediate", "advanced"], id: \.self) { value in
                Button(value.capitalized) { model.level = value }
            }
        }
    }
}

private struct InviteSheet: View {
    @ObservedObject var model: DiscoverModel
    let target: ProfileSummary
    @Environment(\.dismiss) private var dismiss
    @State private var activityID: UUID?
    @State private var startsAt = ""
    @State private var note = ""

    init(model: DiscoverModel, target: ProfileSummary) {
        self.model = model
        self.target = target
        _activityID = State(initialValue: model.activityID)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Invitation") {
                    Text("Invite \(target.displayName) to train together.")
                    Menu(model.taxonomy.first { $0.id == activityID }?.name ?? "Choose activity") {
                        ForEach(model.taxonomy) { activity in
                            Button(activity.name) { activityID = activity.id }
                        }
                    }
                    TextField("Start time, ISO-8601 UTC", text: $startsAt)
                    TextField("Note (optional)", text: $note)
                }
                if let error = model.error {
                    Section { Text(error).foregroundStyle(.red) }
                }
            }
            .navigationTitle("Invite to train")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Send") {
                        guard let activityID else { return }
                        Task {
                            if await model.sendInvitation(
                                target: target,
                                activityID: activityID,
                                startsAt: startsAt,
                                note: note
                            ) {
                                dismiss()
                            }
                        }
                    }
                    .disabled(activityID == nil || startsAt.isEmpty)
                }
            }
        }
    }
}
