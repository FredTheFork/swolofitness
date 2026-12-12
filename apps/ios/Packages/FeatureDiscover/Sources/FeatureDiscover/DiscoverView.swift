import SwoloSession
import SwiftUI
import SwoloUI

public struct DiscoverView: View {
    @StateObject private var model: DiscoverModel

    private let sections = [
        "People", "Partner", "Groups", "Connections", "Invites", "Privacy", "Search"
    ]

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
                SwoloHeader("Discover", eyebrow: "Find your people")
                    .padding(.horizontal, SwoloMetrics.screenPadding)
                    .padding(.top, 8)
                    .padding(.bottom, 12)
                sectionPicker
                if model.loading {
                    SwoloLoading()
                }
                if let text = model.error ?? model.notice {
                    HStack(alignment: .top, spacing: 10) {
                        SwoloNotice(text, isError: model.error != nil)
                        Button("Dismiss") { model.dismissMessages() }
                            .font(SwoloType.label)
                            .foregroundStyle(SwoloPalette.textSecondary)
                    }
                    .padding(.horizontal, SwoloMetrics.screenPadding)
                    .padding(.vertical, 8)
                }
                content
            }
            .background(SwoloCanvasBackground())
            .navigationTitle("Discover")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar(.hidden, for: .navigationBar)
            .task { await model.load() }
            .sheet(item: $model.inviteTarget) { target in
                InviteSheet(model: model, target: target)
            }
            .sheet(isPresented: $model.sharedPresented) {
                sharedContextView
            }
        }
    }

    // MARK: - Shared context sheet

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
                        Text("No shared clubs, venues or connections yet.")
                            .foregroundStyle(SwoloPalette.textSecondary)
                    }
                }
            }
            .swoloPlainSurface()
            .tint(SwoloPalette.accent)
            .navigationTitle("Shared context")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Close") { model.sharedPresented = false }
                }
            }
        }
    }

    // MARK: - Section picker

    private var sectionPicker: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(sections.indices, id: \.self) { index in
                    SwoloChip(sections[index], selected: model.section == index) {
                        selectSection(index)
                    }
                }
            }
            .padding(.horizontal, SwoloMetrics.screenPadding)
            .padding(.vertical, 4)
        }
    }

    private func selectSection(_ index: Int) {
        model.section = index
        if index == 3 { Task { await model.loadConnections() } }
        if index == 4 { Task { await model.loadInvitations() } }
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

    /// One scroll container with the canvas and tab-bar inset every section shares.
    private func sectionScroll<Content: View>(
        spacing: CGFloat = 14,
        @ViewBuilder content: () -> Content
    ) -> some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: spacing) {
                content()
            }
            .padding(.horizontal, SwoloMetrics.screenPadding)
            .padding(.top, 6)
        }
    }

    // MARK: - Search

    private var search: some View {
        sectionScroll {
            Text(
                "Search people, clubs, crews, events, activities, venues, trainers, posts and hashtags. Results respect blocks, privacy and age rules."
            )
            .font(SwoloType.caption)
            .foregroundStyle(SwoloPalette.textSecondary)

            SwoloCard {
                TextField("Search SWOLO", text: $model.searchQuery)
                    .textFieldStyle(SwoloFieldStyle())
                    .textInputAutocapitalization(.never)
                    .onSubmit { Task { await model.runSearch() } }
                TextField("Filter by city (optional)", text: $model.searchCity)
                    .textFieldStyle(SwoloFieldStyle())
                    .onSubmit { Task { await model.runSearch() } }
                HStack(spacing: 10) {
                    Menu {
                        Button("Any time") { model.searchAvailability = "any" }
                        Button("Weekday morning") { model.searchAvailability = "weekday_morning" }
                        Button("Weekday evening") { model.searchAvailability = "weekday_evening" }
                        Button("Weekend") { model.searchAvailability = "weekend" }
                    } label: {
                        SwoloChip(
                            availabilityLabel(model.searchAvailability),
                            systemImage: "clock",
                            selected: model.searchAvailability != "any"
                        )
                    }
                    Menu {
                        Button("Relevance") { model.searchSort = "relevance" }
                        Button("Distance") { model.searchSort = "distance" }
                        Button("Newest") { model.searchSort = "newest" }
                        Button("Popular") { model.searchSort = "popular" }
                    } label: {
                        SwoloChip(
                            model.searchSort.capitalized,
                            systemImage: "arrow.up.arrow.down",
                            selected: model.searchSort != "relevance"
                        )
                    }
                    Spacer(minLength: 0)
                }
                SwoloPrimaryButton("Search", busy: model.loading) {
                    Task { await model.runSearch() }
                }
            }

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(
                        ["all", "people", "clubs", "crews", "events", "venues", "trainers", "posts", "hashtags"],
                        id: \.self
                    ) { type in
                        SwoloChip(type.capitalized, selected: model.searchType == type) {
                            model.searchType = type
                            Task { await model.runSearch() }
                        }
                    }
                }
                .padding(.vertical, 2)
            }

            if !model.activityResults.isEmpty {
                SwoloSectionHeader("Matching activities")
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(model.activityResults.prefix(12)) { activity in
                            SwoloChip(
                                activity.name,
                                selected: model.searchActivityID == activity.id
                            ) {
                                model.searchActivityID =
                                    model.searchActivityID == activity.id ? nil : activity.id
                                Task { await model.runSearch() }
                            }
                        }
                    }
                }
            }

            ForEach(model.searchResults) { item in
                searchResultCard(item)
            }
            if model.searchResults.isEmpty && !model.searchQuery.isEmpty {
                SwoloEmptyState(
                    "No results",
                    message: "Try a different word or category.",
                    systemImage: "magnifyingglass"
                )
            }
            HStack {
                SwoloChip("Refresh search", systemImage: "arrow.clockwise") {
                    Task { await model.runSearch() }
                }
                Spacer()
            }
        }
    }

    private func availabilityLabel(_ value: String) -> String {
        switch value {
        case "weekday_morning": return "Weekday morning"
        case "weekday_evening": return "Weekday evening"
        case "weekend": return "Weekend"
        default: return "Any time"
        }
    }

    private func searchResultCard(_ item: SearchItem) -> some View {
        SwoloCard {
            Text(item.type.uppercased())
                .swoloEyebrow()
            Text(item.title)
                .font(SwoloType.headline)
                .foregroundStyle(SwoloPalette.textPrimary)
            if let subtitle = item.subtitle, !subtitle.isEmpty {
                Text(subtitle)
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
            }
            let place = [item.city, item.countryCode].compactMap { $0 }.joined(separator: ", ")
            if !place.isEmpty {
                Text(place)
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textTertiary)
            }
            HStack(spacing: 8) {
                if let distance = item.distanceKm {
                    SwoloChip(String(format: "%.1f km", distance), systemImage: "location")
                }
                if let startsAt = item.startsAt {
                    SwoloChip(
                        "Starts \(SwoloFormatting.dateTime(startsAt))",
                        systemImage: "calendar"
                    )
                }
            }
            Text(item.deepLink)
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
                .lineLimit(1)
                .truncationMode(.middle)
            if let profile = item.profile {
                HStack(spacing: 8) {
                    SwoloChip("Invite", systemImage: "paperplane") {
                        model.inviteTarget = profile
                    }
                    SwoloChip("Block", systemImage: "hand.raised") {
                        Task { await model.block(profile.userId) }
                    }
                    Spacer()
                }
            }
        }
    }

    // MARK: - People

    private var people: some View {
        sectionScroll {
            Text(
                "Recommendations combine shared activities, venues, clubs, availability and coarse area. " +
                    "The score and explanation are calculated by the server."
            )
            .font(SwoloType.caption)
            .foregroundStyle(SwoloPalette.textSecondary)

            if model.isHiddenFromMatching {
                SwoloNotice(
                    "You are hidden from matching. Change this under Privacy if you want to appear.",
                    isError: true
                )
            }

            if model.recommendations.isEmpty {
                SwoloEmptyState(
                    "No matches yet",
                    message: "Add activities, availability and a saved venue. SWOLO uses them to find people near you.",
                    systemImage: "person.2"
                )
            }

            ForEach(model.recommendations) { recommendation in
                recommendationCard(recommendation)
            }

            HStack {
                SwoloChip("Refresh recommendations", systemImage: "arrow.clockwise") {
                    Task { await model.loadPeople() }
                }
                Spacer()
            }
            .padding(.top, 4)
        }
    }

    private func recommendationCard(_ recommendation: Recommendation) -> some View {
        let profile = recommendation.profile
        let isFollowing = model.following.contains(profile.userId)
        let isPending = model.pendingFollows.contains(profile.userId)
        return SwoloCard {
            HStack(alignment: .top, spacing: 12) {
                Button {
                    NotificationCenter.default.post(
                        name: .swoloOpenMember,
                        object: SwoloMemberLink(username: profile.username)
                    )
                } label: {
                    HStack(alignment: .top, spacing: 12) {
                        SwoloAvatar(
                            url: profile.avatarUrl.flatMap(URL.init(string:)),
                            size: 46
                        )
                        VStack(alignment: .leading, spacing: 2) {
                            Text(profile.displayName)
                                .font(SwoloType.headline)
                                .foregroundStyle(SwoloPalette.textPrimary)
                            Text("@\(profile.username)")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                            if profile.verifiedProfessional == true {
                                Text("Verified professional")
                                    .font(SwoloType.caption)
                                    .foregroundStyle(SwoloPalette.accent)
                            }
                        }
                    }
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Open \(profile.displayName) profile")
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 0) {
                    Text("\(Int(recommendation.score * 100))%")
                        .font(SwoloType.numeral)
                        .foregroundStyle(SwoloPalette.textPrimary)
                    Text("match")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textTertiary)
                }
            }
            if recommendation.reasons.contains(where: { $0.count > 40 }) {
                ForEach(recommendation.reasons, id: \.self) { reason in
                    Text("• \(reason)")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
            } else {
                ForEach(
                    Array(swoloChunks(recommendation.reasons, size: 2).enumerated()),
                    id: \.offset
                ) { _, row in
                    HStack(spacing: 6) {
                        ForEach(row, id: \.self) { reason in
                            SwoloChip(reason)
                        }
                        Spacer(minLength: 0)
                    }
                }
            }
            Rectangle()
                .fill(SwoloPalette.hairline)
                .frame(height: 1)
            HStack(spacing: 8) {
                // The white capsule marks the primary action; a followed member gets
                // an explicit "Unfollow" so the label states what a tap does.
                if isFollowing {
                    SwoloChip("Unfollow", systemImage: "checkmark") {
                        Task { await model.toggleFollow(profile.userId) }
                    }
                } else if isPending {
                    SwoloChip("Requested", systemImage: "clock")
                        .opacity(0.5)
                } else {
                    SwoloChip("Follow", systemImage: "plus", selected: true) {
                        Task { await model.toggleFollow(profile.userId) }
                    }
                }
                SwoloChip("Connect", systemImage: "link") {
                    Task { await model.connect(profile.userId) }
                }
                SwoloChip("Invite", systemImage: "paperplane") {
                    model.inviteTarget = profile
                }
                Spacer(minLength: 0)
                Menu {
                    Button("Not for me", role: .destructive) {
                        Task { await model.dismiss(recommendation) }
                    }
                    Button("Mute") {
                        Task { await model.mute(profile.userId) }
                    }
                    Button("Block", role: .destructive) {
                        Task { await model.block(profile.userId) }
                    }
                } label: {
                    Image(systemName: "ellipsis")
                        .swoloFont(15, weight: .semibold)
                        .foregroundStyle(SwoloPalette.textSecondary)
                        .frame(width: 34, height: 34)
                        .background(SwoloPalette.glass)
                        .clipShape(Circle())
                }
                .accessibilityLabel("More options")
            }
        }
    }

    // MARK: - Partner

    private var partner: some View {
        sectionScroll {
            Text("Find a partner for a specific activity, venue, date and level.")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)
            SwoloCard {
                activityMenu
                levelMenu
                TextField("Venue ID (optional)", text: $model.venueID)
                    .textFieldStyle(SwoloFieldStyle())
                    .textInputAutocapitalization(.never)
                TextField(
                    "Start time, ISO-8601 UTC (e.g. 2026-12-11T18:00:00Z)",
                    text: $model.startsAt
                )
                .textFieldStyle(SwoloFieldStyle())
                .textInputAutocapitalization(.never)
                SwoloPrimaryButton("Find compatible people", busy: model.loading) {
                    Task { await model.searchPartner() }
                }
            }
            if !model.partnerResults.isEmpty {
                SwoloSectionHeader("Compatible people")
            }
            ForEach(model.partnerResults) { result in
                recommendationCard(result)
            }
        }
    }

    // MARK: - Groups

    private var groups: some View {
        sectionScroll {
            Text("Small groups of three to eight people. Every member passes the same block, age and privacy rules.")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)
            SwoloCard {
                activityMenu
                TextField("Venue ID (optional)", text: $model.venueID)
                    .textFieldStyle(SwoloFieldStyle())
                    .textInputAutocapitalization(.never)
                TextField("Start time, ISO-8601 UTC (optional)", text: $model.startsAt)
                    .textFieldStyle(SwoloFieldStyle())
                    .textInputAutocapitalization(.never)
                HStack {
                    Text("Group size")
                        .font(SwoloType.body)
                        .foregroundStyle(SwoloPalette.textSecondary)
                    Spacer()
                    Stepper(
                        "\(model.groupSize)",
                        value: $model.groupSize,
                        in: 3...8
                    )
                    .labelsHidden()
                    Text("\(model.groupSize)")
                        .font(SwoloType.headline)
                        .foregroundStyle(SwoloPalette.textPrimary)
                        .frame(minWidth: 22)
                }
                .tint(SwoloPalette.accent)
                SwoloPrimaryButton("Find a group", busy: model.loading) {
                    Task { await model.findGroups() }
                }
            }
            ForEach(model.groups) { group in
                SwoloCard {
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(group.activity.name)
                                .font(SwoloType.headline)
                                .foregroundStyle(SwoloPalette.textPrimary)
                            Text("Group fit")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textTertiary)
                        }
                        Spacer()
                        Text("\(Int(group.score * 100))%")
                            .font(SwoloType.numeral)
                            .foregroundStyle(SwoloPalette.textPrimary)
                    }
                    ForEach(group.reasons, id: \.self) { reason in
                        Text("• \(reason)")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                    }
                    Text(group.members.map(\.displayName).joined(separator: ", "))
                        .font(SwoloType.callout)
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
            }
        }
    }

    // MARK: - Connections

    private var connections: some View {
        sectionScroll {
            Text("Connections are mutual. Follows are one-way. Blocked members never appear in matching or requests.")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)

            HStack(spacing: 8) {
                SwoloChip("Incoming", selected: model.connectionDirection == "incoming") {
                    setConnectionDirection("incoming")
                }
                SwoloChip("Outgoing", selected: model.connectionDirection == "outgoing") {
                    setConnectionDirection("outgoing")
                }
                Spacer()
            }

            if !model.followRequests.isEmpty {
                SwoloSectionHeader("Follow requests")
                ForEach(model.followRequests) { request in
                    SwoloCard {
                        HStack(alignment: .top, spacing: 12) {
                            SwoloAvatar(
                                url: request.requester.avatarUrl.flatMap(URL.init(string:)),
                                size: 40
                            )
                            VStack(alignment: .leading, spacing: 2) {
                                Text(request.requester.displayName)
                                    .font(SwoloType.headline)
                                    .foregroundStyle(SwoloPalette.textPrimary)
                                Text("@\(request.requester.username)")
                                    .font(SwoloType.caption)
                                    .foregroundStyle(SwoloPalette.textSecondary)
                            }
                            Spacer()
                        }
                        HStack(spacing: 8) {
                            SwoloChip("Accept", systemImage: "checkmark", selected: true) {
                                Task { await model.respondFollowRequest(request, accept: true) }
                            }
                            SwoloChip("Decline", systemImage: "xmark") {
                                Task { await model.respondFollowRequest(request, accept: false) }
                            }
                            Spacer()
                        }
                    }
                }
            }

            SwoloSectionHeader("Connection requests")
            if model.connectionRequests.isEmpty {
                SwoloEmptyState(
                    "No connection requests",
                    message: "Requests you send and receive appear here.",
                    systemImage: "link"
                )
            }
            ForEach(model.connectionRequests) { request in
                SwoloCard {
                    HStack(alignment: .top, spacing: 12) {
                        SwoloAvatar(
                            url: request.profile?.avatarUrl.flatMap(URL.init(string:)),
                            size: 40
                        )
                        VStack(alignment: .leading, spacing: 2) {
                            Text(request.profile?.displayName ?? "Member")
                                .font(SwoloType.headline)
                                .foregroundStyle(SwoloPalette.textPrimary)
                            if let username = request.profile?.username {
                                Text("@\(username)")
                                    .font(SwoloType.caption)
                                    .foregroundStyle(SwoloPalette.textSecondary)
                            }
                        }
                        Spacer()
                        Text(request.status.capitalized)
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textTertiary)
                    }
                    if let message = request.message, !message.isEmpty {
                        Text(message)
                            .font(SwoloType.body)
                            .foregroundStyle(SwoloPalette.textSecondary)
                    }
                    if request.status == "pending" && model.connectionDirection == "incoming" {
                        HStack(spacing: 8) {
                            SwoloChip("Accept", systemImage: "checkmark", selected: true) {
                                Task { await model.respondConnectionRequest(request, accept: true) }
                            }
                            SwoloChip("Decline", systemImage: "xmark") {
                                Task { await model.respondConnectionRequest(request, accept: false) }
                            }
                            Spacer()
                        }
                    }
                }
            }

            SwoloSectionHeader("Your connections")
            if model.connections.isEmpty {
                SwoloEmptyState(
                    "No connections yet",
                    message: "Connections are mutual and stay private.",
                    systemImage: "person.2"
                )
            }
            ForEach(Array(model.connections.enumerated()), id: \.offset) { _, connection in
                if let profile = connection.profile {
                    SwoloCard {
                        HStack(alignment: .top, spacing: 12) {
                            SwoloAvatar(
                                url: profile.avatarUrl.flatMap(URL.init(string:)),
                                size: 40
                            )
                            VStack(alignment: .leading, spacing: 2) {
                                Text(profile.displayName)
                                    .font(SwoloType.headline)
                                    .foregroundStyle(SwoloPalette.textPrimary)
                                Text("@\(profile.username)")
                                    .font(SwoloType.caption)
                                    .foregroundStyle(SwoloPalette.textSecondary)
                            }
                            Spacer()
                        }
                        HStack(spacing: 8) {
                            SwoloChip("Shared context", systemImage: "square.stack") {
                                Task { await model.openSharedContext(userID: profile.userId, name: profile.displayName) }
                            }
                            SwoloChip("Remove", systemImage: "person.badge.minus") {
                                Task { await model.removeConnection(profile.userId) }
                            }
                            Spacer()
                        }
                    }
                }
            }
            HStack {
                SwoloChip("Refresh connections", systemImage: "arrow.clockwise") {
                    Task { await model.loadConnections() }
                }
                Spacer()
            }
        }
    }

    private func setConnectionDirection(_ value: String) {
        Task { await model.setConnectionDirection(value) }
    }

    // MARK: - Invites

    private var invites: some View {
        sectionScroll {
            HStack(spacing: 8) {
                SwoloChip("Incoming", selected: model.invitationDirection == "incoming") {
                    setInvitationDirection("incoming")
                }
                SwoloChip("Outgoing", selected: model.invitationDirection == "outgoing") {
                    setInvitationDirection("outgoing")
                }
                Spacer()
                SwoloChip("Refresh", systemImage: "arrow.clockwise") {
                    Task { await model.loadInvitations() }
                }
            }
            if model.invitations.isEmpty {
                SwoloEmptyState(
                    "No invitations yet",
                    message: "Invite someone from People, Partner or Search.",
                    systemImage: "paperplane"
                )
            }
            ForEach(model.invitations) { invitation in
                SwoloCard {
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(invitation.counterpart?.displayName ?? "Member")
                                .font(SwoloType.headline)
                                .foregroundStyle(SwoloPalette.textPrimary)
                            Text("\(invitation.activity.name) · \(invitation.startsAt)")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                        }
                        Spacer()
                        Text(invitation.status.capitalized)
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textTertiary)
                    }
                    if let note = invitation.note {
                        Text(note)
                            .font(SwoloType.body)
                            .foregroundStyle(SwoloPalette.textSecondary)
                    }
                    if invitation.status == "pending" {
                        HStack(spacing: 8) {
                            if model.invitationDirection == "incoming" {
                                SwoloChip("Accept", systemImage: "checkmark", selected: true) {
                                    Task { await model.respond(invitation, accept: true) }
                                }
                                SwoloChip("Decline", systemImage: "xmark") {
                                    Task { await model.respond(invitation, accept: false) }
                                }
                            } else {
                                SwoloChip("Withdraw", systemImage: "xmark") {
                                    Task { await model.withdraw(invitation) }
                                }
                            }
                            Spacer()
                        }
                    }
                }
            }
        }
    }

    private func setInvitationDirection(_ value: String) {
        model.invitationDirection = value
        Task { await model.loadInvitations() }
    }

    // MARK: - Privacy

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
                    .textFieldStyle(SwoloFieldStyle())
                HStack(spacing: 8) {
                    SwoloChip("Save area", systemImage: "checkmark", selected: true) {
                        Task { await model.saveCity() }
                    }
                    SwoloChip("Remove", systemImage: "trash") {
                        Task { await model.clearCity() }
                    }
                    Spacer()
                }
                Text("Only a town and a coarsened point are stored. Others see a distance band, never your coordinates.")
                    .font(.caption)
            }

            Section("Weekly availability") {
                Text("Set the windows when you are usually free. Times use your device time zone and are converted on the server for each date and DST change.")
                    .font(.caption)
                ForEach(model.availability.indices, id: \.self) { index in
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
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
                            .tint(SwoloPalette.textPrimary)
                            Spacer()
                            SwoloChip(
                                model.availability[index].kind == "override" ? "One-off" : "Recurring",
                                selected: model.availability[index].kind == "override"
                            ) {
                                if model.availability[index].kind == "override" {
                                    model.availability[index].kind = "recurring"
                                    model.availability[index].validFrom = nil
                                    model.availability[index].validTo = nil
                                } else {
                                    model.availability[index].kind = "override"
                                }
                            }
                        }
                        HStack(spacing: 8) {
                            TextField(
                                "18:00",
                                text: Binding(
                                    get: { model.availability[index].startLocalTime },
                                    set: { model.availability[index].startLocalTime = $0 }
                                )
                            )
                            .textFieldStyle(SwoloFieldStyle())
                            .keyboardType(.numbersAndPunctuation)
                            Text("to")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textTertiary)
                            TextField(
                                "20:00",
                                text: Binding(
                                    get: { model.availability[index].endLocalTime },
                                    set: { model.availability[index].endLocalTime = $0 }
                                )
                            )
                            .textFieldStyle(SwoloFieldStyle())
                            .keyboardType(.numbersAndPunctuation)
                        }
                        if model.availability[index].kind == "override" {
                            HStack(spacing: 8) {
                                TextField(
                                    "Valid from YYYY-MM-DD",
                                    text: Binding(
                                        get: { model.availability[index].validFrom ?? "" },
                                        set: { model.availability[index].validFrom = $0.isEmpty ? nil : $0 }
                                    )
                                )
                                .textFieldStyle(SwoloFieldStyle())
                                .keyboardType(.numbersAndPunctuation)
                                TextField(
                                    "Valid to YYYY-MM-DD",
                                    text: Binding(
                                        get: { model.availability[index].validTo ?? "" },
                                        set: { model.availability[index].validTo = $0.isEmpty ? nil : $0 }
                                    )
                                )
                                .textFieldStyle(SwoloFieldStyle())
                                .keyboardType(.numbersAndPunctuation)
                            }
                        }
                        HStack(spacing: 8) {
                            SwoloChip("Remove window", systemImage: "minus.circle") {
                                model.removeAvailability(at: index)
                            }
                            Spacer()
                        }
                    }
                    .padding(.vertical, 4)
                }
                HStack(spacing: 8) {
                    SwoloChip("Add window", systemImage: "plus", selected: true) {
                        model.addAvailability()
                    }
                    SwoloChip("Save availability", systemImage: "checkmark") {
                        Task { await model.saveAvailability() }
                    }
                    Spacer()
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
                SwoloChip("Reset derived routine", systemImage: "arrow.counterclockwise") {
                    Task { await model.resetRoutine() }
                }
                ForEach(model.routine.data) { signal in
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(signal.kind.replacingOccurrences(of: "_", with: " ").capitalized)
                                .font(SwoloType.body)
                                .foregroundStyle(SwoloPalette.textPrimary)
                            Text("\(signal.value) · \(signal.sampleSize) samples")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                        }
                        Spacer()
                        Button("Remove", role: .destructive) {
                            Task { await model.removeSignal(signal) }
                        }
                        .font(SwoloType.caption)
                    }
                }
            }
        }
        .swoloPlainSurface()
        .tint(SwoloPalette.accent)
    }

    // MARK: - Menus

    private var activityMenu: some View {
        Menu {
            ForEach(model.taxonomy) { activity in
                Button(activity.name) { model.activityID = activity.id }
            }
        } label: {
            HStack {
                Text(model.selectedActivityName ?? "Choose activity")
                    .font(SwoloType.body)
                    .foregroundStyle(SwoloPalette.textPrimary)
                Spacer()
                Image(systemName: "chevron.down")
                    .swoloFont(12, weight: .semibold)
                    .foregroundStyle(SwoloPalette.textTertiary)
            }
            .padding(.horizontal, 16)
            .frame(height: 52)
            .background(SwoloPalette.inkRaised)
            .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                    .stroke(SwoloPalette.hairline, lineWidth: 1)
            )
        }
    }

    private var levelMenu: some View {
        HStack {
            Text("Level")
                .font(SwoloType.body)
                .foregroundStyle(SwoloPalette.textSecondary)
            Spacer()
            Menu {
                ForEach(["any", "beginner", "intermediate", "advanced"], id: \.self) { value in
                    Button(value.capitalized) { model.level = value }
                }
            } label: {
                SwoloChip(model.level.capitalized, systemImage: "slider.horizontal.3", selected: model.level != "any")
            }
        }
    }
}

/// Splits a short list into fixed-size rows for the wrapping chip layout.
private func swoloChunks<T>(_ items: [T], size: Int) -> [[T]] {
    guard size > 0, !items.isEmpty else { return [] }
    return stride(from: 0, to: items.count, by: size).map { start in
        Array(items[start..<min(start + size, items.count)])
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
                    Section {
                        SwoloNotice(error, isError: true)
                    }
                }
            }
            .swoloPlainSurface()
            .tint(SwoloPalette.accent)
            .navigationTitle("Invite to train")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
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
