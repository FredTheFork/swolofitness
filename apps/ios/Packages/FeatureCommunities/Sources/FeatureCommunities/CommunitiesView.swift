import Foundation
import SwoloSession
import SwiftUI
import SwoloUI

public struct CommunitiesView: View {
    @StateObject private var model: CommunitiesModel
    @State private var showCreateClub = false
    @State private var showCreateCrew = false

    public init(baseURL: URL, session: SessionManager, clientVersion: String) {
        _model = StateObject(
            wrappedValue: CommunitiesModel(
                baseURL: baseURL,
                session: session,
                clientVersion: clientVersion
            )
        )
    }

    public var body: some View {
        NavigationStack {
            ZStack(alignment: .top) {
                SwoloCanvasBackground()
                VStack(spacing: 12) {
                    SwoloHeader("Communities", eyebrow: "Clubs and crews") {
                        SwoloIconButton(
                            "plus",
                            label: model.section == 1 ? "Create crew" : "Create club"
                        ) {
                            if model.section == 1 {
                                showCreateCrew = true
                            } else {
                                showCreateClub = true
                            }
                        }
                    }
                    .padding(.horizontal, SwoloMetrics.screenPadding)

                    sectionPicker
                        .padding(.horizontal, SwoloMetrics.screenPadding)

                    if model.loading {
                        SwoloLoading()
                    }

                    messageBanner
                        .padding(.horizontal, SwoloMetrics.screenPadding)

                    content
                }
                .padding(.top, 8)
            }
            .toolbar(.hidden, for: .navigationBar)
            .task { await model.load() }
            .sheet(isPresented: $showCreateClub) {
                CreateClubView(model: model, taxonomy: model.taxonomy)
            }
            .sheet(isPresented: $showCreateCrew) {
                CreateCrewView(model: model, taxonomy: model.taxonomy)
            }
            .sheet(item: $model.selectedClub) { club in
                ClubDetailView(model: model, clubID: club.id)
            }
            .sheet(item: $model.selectedCrew) { crew in
                CrewDetailView(model: model, crewID: crew.id)
            }
            .sheet(item: $model.selectedPost) { post in
                PostDetailView(model: model, post: post)
            }
            .sheet(item: $model.selectedChannel) { channel in
                ChannelView(model: model, channel: channel, crew: false)
            }
            .sheet(item: $model.selectedCrewChannel) { channel in
                ChannelView(model: model, channel: channel, crew: true)
            }
        }
    }

    private var sectionPicker: some View {
        HStack(spacing: 8) {
            SwoloChip("Clubs", selected: model.section == 0) { model.section = 0 }
            SwoloChip("Crews", selected: model.section == 1) { model.section = 1 }
            SwoloChip("Invitations", selected: model.section == 2) { model.section = 2 }
            Spacer(minLength: 0)
        }
    }

    @ViewBuilder
    private var messageBanner: some View {
        if let text = model.error ?? model.notice {
            HStack(alignment: .top, spacing: 12) {
                SwoloNotice(text, isError: model.error != nil)
                Button("Dismiss") { model.dismissMessages() }
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textTertiary)
            }
        }
    }

    @ViewBuilder
    private var content: some View {
        switch model.section {
        case 0: clubs
        case 1: crews
        default: invitations
        }
    }

    private var clubs: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 10) {
                Text("Find a club, or start one for your area, sport or group of friends.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)

                HStack {
                    TextField("Search clubs", text: $model.searchText)
                        .textFieldStyle(SwoloFieldStyle())
                        .onSubmit { Task { await model.refreshClubs() } }
                    Button("Search") { Task { await model.refreshClubs() } }
                        .buttonStyle(.borderedProminent).tint(SwoloPalette.paper).foregroundStyle(SwoloPalette.ink)
                }
                HStack {
                    TextField("Town or city", text: $model.city)
                        .textFieldStyle(SwoloFieldStyle())
                    activityMenu
                }
                HStack {
                    Picker("Sort", selection: Binding(
                        get: { model.sort ?? "relevance" },
                        set: { model.sort = $0 == "relevance" ? nil : $0 }
                    )) {
                        Text("Relevance").tag("relevance")
                        Text("Members").tag("members")
                        Text("Newest").tag("newest")
                    }
                    .pickerStyle(.menu)
                    Spacer()
                    Button("Apply") { Task { await model.refreshClubs() } }
                }

                if model.clubs.isEmpty && !model.loading {
                    SwoloEmptyState(
                        "No clubs found",
                        message: "Try another search, or create a club.",
                        systemImage: "person.3"
                    )
                }

                ForEach(model.clubs) { club in
                    Button {
                        Task { await model.openClub(club.id) }
                    } label: {
                        clubCard(club)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding()
        }
    }

    private var crews: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 10) {
                Text("Crews are small recurring groups. They can stand alone or belong to a club.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                HStack(spacing: 8) {
                    SwoloChip("Discover", selected: model.crewScope == "discover") {
                        model.crewScope = "discover"
                    }
                    SwoloChip("My crews", selected: model.crewScope == "mine") {
                        model.crewScope = "mine"
                    }
                    Spacer(minLength: 0)
                }
                .onChange(of: model.crewScope) { _, _ in
                    Task { await model.refreshCrews() }
                }
                activityMenu

                if model.crews.isEmpty && !model.loading {
                    SwoloEmptyState(
                        "No crews yet",
                        message: "Crews are small groups from your clubs. " +
                            "Create one to train together.",
                        systemImage: "person.2"
                    )
                }

                ForEach(model.crews) { crew in
                    Button {
                        Task { await model.openCrew(crew.id) }
                    } label: {
                        crewCard(crew)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding()
        }
    }

    private var invitations: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Button("Refresh invitations") { Task { await model.refreshInvitations() } }
                                    Text("Club invitations").font(SwoloType.title).foregroundStyle(SwoloPalette.textPrimary)
                if model.clubInvitations.isEmpty {
                    SwoloEmptyState(
                        "No club invitations",
                        message: "Invitations to clubs appear here.",
                        systemImage: "envelope"
                    )
                }
                ForEach(model.clubInvitations) { invitation in
                    VStack(alignment: .leading, spacing: 8) {
                        Text(invitation.clubName)
                            .font(SwoloType.headline)
                            .foregroundStyle(SwoloPalette.textPrimary)
                        Text("Invited by \(invitation.inviter?.displayName ?? "a club manager")")
                            .font(.footnote)
                        Text("Expires \(invitation.expiresAt)")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        HStack(spacing: 8) {
                            SwoloChip("Accept", selected: true) {
                                Task { await model.respondToClubInvitation(invitation, accept: true) }
                            }
                            SwoloChip("Decline") {
                                Task { await model.respondToClubInvitation(invitation, accept: false) }
                            }
                        }
                    }
                    .padding()
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .swoloCardSurface()
                }

                Divider()
                Text("Crew invitations").font(SwoloType.title).foregroundStyle(SwoloPalette.textPrimary)
                if model.crewInvitations.isEmpty {
                    SwoloEmptyState(
                        "No crew invitations",
                        message: "Invitations to crews appear here.",
                        systemImage: "envelope"
                    )
                }
                ForEach(model.crewInvitations) { invitation in
                    VStack(alignment: .leading, spacing: 8) {
                        Text(invitation.crewName ?? "Crew")
                            .font(SwoloType.headline)
                            .foregroundStyle(SwoloPalette.textPrimary)
                        Text("Invited by \(invitation.inviter?.displayName ?? "the crew leader")")
                            .font(.footnote)
                        HStack(spacing: 8) {
                            SwoloChip("Accept", selected: true) {
                                Task { await model.respondToCrewInvitation(invitation, accept: true) }
                            }
                            SwoloChip("Decline") {
                                Task { await model.respondToCrewInvitation(invitation, accept: false) }
                            }
                        }
                    }
                    .padding()
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .swoloCardSurface()
                }
            }
            .padding()
        }
    }

    private var activityMenu: some View {
        Menu {
            Button("Any activity") { model.activityID = nil }
            ForEach(model.taxonomy.prefix(80)) { activity in
                Button(activity.name) { model.activityID = activity.id }
            }
        } label: {
            Label(
                model.taxonomy.first { $0.id == model.activityID }?.name ?? "Activity",
                systemImage: "figure.run"
            )
        }
        .buttonStyle(.bordered)
    }

    private func clubCard(_ club: Club) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                Text(club.name)
                    .font(SwoloType.title)
                    .foregroundStyle(SwoloPalette.textPrimary)
                    .multilineTextAlignment(.leading)
                Spacer(minLength: 8)
                SwoloChip(
                    club.privacyMode.replacingOccurrences(of: "_", with: " ").capitalized
                )
            }
            if let description = club.description {
                Text(description)
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
            }
            HStack(alignment: .bottom, spacing: 18) {
                SwoloStat(value: "\(club.memberCount)", label: "members")
                if !club.locationLabel.isEmpty {
                    Label(club.locationLabel, systemImage: "mappin")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
                Spacer(minLength: 0)
                Image(systemName: "arrow.up.right")
                    .swoloFont(13, weight: .semibold)
                    .foregroundStyle(SwoloPalette.textTertiary)
            }
            if let activities = club.activities, !activities.isEmpty {
                Text(activities.map(\.name).joined(separator: ", "))
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
            }
            HStack {
                if club.isMember {
                    Label("Member", systemImage: "checkmark.circle.fill")
                        .font(SwoloType.label)
                        .foregroundStyle(SwoloPalette.accent)
                } else if club.viewerMembership == "requested" {
                    Label("Request pending", systemImage: "clock")
                        .font(SwoloType.label)
                        .foregroundStyle(SwoloPalette.warning)
                }
                Spacer()
                Text("View club")
                    .font(SwoloType.label)
                    .foregroundStyle(SwoloPalette.textPrimary)
            }
        }
        .padding(SwoloMetrics.cardPadding)
        .frame(maxWidth: .infinity, alignment: .leading)
        .swoloCardSurface()
    }

    private func crewCard(_ crew: Crew) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                Text(crew.name)
                    .font(SwoloType.title)
                    .foregroundStyle(SwoloPalette.textPrimary)
                    .multilineTextAlignment(.leading)
                Spacer(minLength: 8)
                SwoloChip(
                    crew.joinPolicy.replacingOccurrences(of: "_", with: " ").capitalized
                )
            }
            if let description = crew.description {
                Text(description)
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.textSecondary)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
            }
            HStack(alignment: .bottom, spacing: 18) {
                SwoloStat(value: "\(crew.memberCount)", label: "members")
                if let events = crew.eventCount {
                    SwoloStat(value: "\(events)", label: "sessions")
                }
                Spacer(minLength: 0)
                Image(systemName: "arrow.up.right")
                    .swoloFont(13, weight: .semibold)
                    .foregroundStyle(SwoloPalette.textTertiary)
            }
            Label(crew.activityName ?? "Activity", systemImage: "figure.run")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)
            if crew.isMember {
                Label(
                    crew.isLeader ? "You lead this crew" : "Member",
                    systemImage: "checkmark.circle.fill"
                )
                .font(SwoloType.label)
                .foregroundStyle(SwoloPalette.accent)
            }
        }
        .padding(SwoloMetrics.cardPadding)
        .frame(maxWidth: .infinity, alignment: .leading)
        .swoloCardSurface()
    }
}

/// Card surface shared by the community screens.
extension View {
    func swoloCardSurface(cornerRadius: CGFloat = SwoloRadius.card) -> some View {
        self
            .background(SwoloPalette.inkElevated)
            .clipShape(RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .stroke(SwoloPalette.hairline, lineWidth: 1)
            )
    }
}

// MARK: - Club detail

struct ClubDetailView: View {
    @ObservedObject var model: CommunitiesModel
    let clubID: UUID
    @Environment(\.dismiss) private var dismiss
    @State private var showInvite = false
    @State private var showCreateChannel = false
    @State private var showLeaveConfirm = false
    @State private var showArchiveConfirm = false

    private var club: Club? {
        model.selectedClub?.id == clubID ? model.selectedClub : nil
    }

    var body: some View {
        NavigationStack {
            Group {
                if let club {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 12) {
                            header(club)
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 8) {
                                    clubTabChip("Feed", 0)
                                    clubTabChip("Members", 1)
                                    clubTabChip("Channels", 2)
                                    clubTabChip("Milestones", 3)
                                    clubTabChip("Settings", 4)
                                }
                            }
                            tabContent(club)
                        }
                        .padding()
                    }
                } else if model.detailLoading {
                    SwoloLoading()
                } else {
                    ContentUnavailableView("Club unavailable", systemImage: "person.3")
                }
            }
            .navigationTitle(club?.name ?? "Club")
            .navigationBarTitleDisplayMode(.inline)
            .background(SwoloPalette.ink)
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") {
                        model.closeClub()
                        dismiss()
                    }
                }
                ToolbarItem(placement: .primaryAction) {
                    Button {
                        guard let club else { return }
                        NotificationCenter.default.post(
                            name: .swoloReport,
                            object: SwoloReportLink(
                                targetType: "club",
                                targetId: club.id.uuidString.lowercased(),
                                label: "Club: \(club.name)"
                            )
                        )
                    } label: {
                        Image(systemName: "flag")
                    }
                    .accessibilityLabel("Report club")
                    .disabled(club == nil)
                }
            }
            .task(id: clubID) { await model.openClub(clubID) }
            .sheet(isPresented: $showInvite) {
                InviteMemberView { userID, role in
                    await model.inviteMember(userID: userID, role: role)
                }
            }
            .sheet(isPresented: $showCreateChannel) {
                CreateChannelView { name, kind, visibility, description, roles in
                    await model.createChannel(
                        name: name,
                        kind: kind,
                        visibility: visibility,
                        description: description,
                        roles: roles
                    )
                }
            }
            .alert(
                "Archive this club?",
                isPresented: $showArchiveConfirm
            ) {
                Button("Archive", role: .destructive) {
                    Task { await model.archiveSelectedClub(); dismiss() }
                }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("Members lose access immediately. The club and its history are retained but hidden.")
            }
            .confirmationDialog(
                "Leave this club?",
                isPresented: $showLeaveConfirm,
                titleVisibility: .visible
            ) {
                Button("Leave club", role: .destructive) {
                    Task { await model.leaveSelectedClub(); dismiss() }
                }
            }
        }
    }

    private func clubTabChip(_ title: String, _ index: Int) -> some View {
        SwoloChip(title, selected: model.clubTab == index) { model.clubTab = index }
    }

    private func header(_ club: Club) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 6) {
                    Text(club.name)
                        .swoloDisplay(28)
                        .foregroundStyle(SwoloPalette.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(club.privacyMode.replacingOccurrences(of: "_", with: " ").capitalized)
                        .font(SwoloType.label)
                        .foregroundStyle(SwoloPalette.textTertiary)
                }
                Spacer(minLength: 8)
                if let organiser = club.organiser {
                    VStack(alignment: .trailing) {
                        Text("Organiser").font(SwoloType.caption).foregroundStyle(SwoloPalette.textTertiary)
                        Text(organiser.displayName).font(SwoloType.label).foregroundStyle(SwoloPalette.textPrimary)
                    }
                }
            }
            if let avatar = club.avatarUrl, let url = URL(string: avatar) {
                AsyncImage(url: url) { phase in
                    if case .success(let image) = phase {
                        image.resizable().scaledToFill()
                    } else {
                        Color.secondary.opacity(0.15)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: 160)
                .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
            }
            if let description = club.description {
                Text(description)
                    .font(SwoloType.body)
                    .foregroundStyle(SwoloPalette.textSecondary)
            }
            HStack(spacing: 18) {
                SwoloStat(value: "\(club.memberCount)", label: "members")
                if !club.locationLabel.isEmpty {
                    Label(club.locationLabel, systemImage: "mappin")
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textSecondary)
                }
            }
            if club.beginnerFriendly == true {
                Label("Beginner friendly", systemImage: "leaf")
            }
            if club.allAbilitiesWelcome == true {
                Label("All abilities welcome", systemImage: "figure.roll")
            }
            if let welcome = club.welcomeMessage, !welcome.isEmpty {
                Text(welcome).font(.footnote).italic()
            }
            if let venues = club.venues, !venues.isEmpty {
                Text("Venues: \(venues.map(\.name).joined(separator: ", "))").font(.footnote)
            }
            if let trainers = club.trainers, !trainers.isEmpty {
                Text("Trainers: \(trainers.map(\.displayName).joined(separator: ", "))").font(.footnote)
            }
            if let rules = club.rules?.body, !rules.isEmpty {
                DisclosureGroup("Club rules") {
                    Text(rules).font(.footnote)
                }
            }
            actionButtons(club)
        }
        .padding(SwoloMetrics.cardPadding)
        .swoloCardSurface()
    }

    @ViewBuilder
    private func actionButtons(_ club: Club) -> some View {
        if club.isMember {
            HStack {
                if club.viewerRole == "owner" {
                    Label("Owner", systemImage: "crown.fill").font(.caption)
                } else {
                    Button("Leave club", role: .destructive) { showLeaveConfirm = true }
                }
                Spacer()
                if club.can("club.manage") {
                    Button("Archive", role: .destructive) { showArchiveConfirm = true }
                }
                if model.canManageMembers {
                    Button {
                        showInvite = true
                    } label: {
                        Label("Invite", systemImage: "person.badge.plus")
                    }
                }
            }
        } else if club.viewerMembership == "requested" {
            Label("Membership request pending", systemImage: "clock")
                .font(.footnote)
        } else if club.viewerMembership == "invited" {
            Label("You have an invitation — check Invitations.", systemImage: "envelope")
                .font(.footnote)
        } else {
            Button {
                Task { await model.joinSelectedClub() }
            } label: {
                Text(club.privacyMode == "public" ? "Join club" : "Request membership")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent).tint(SwoloPalette.paper).foregroundStyle(SwoloPalette.ink)
            .disabled(model.busy)
        }
    }

    @ViewBuilder
    private func tabContent(_ club: Club) -> some View {
        switch model.clubTab {
        case 0: ClubFeedView(model: model, club: club)
        case 1: ClubMembersView(model: model, club: club)
        case 2: ClubChannelsView(model: model, club: club) { showCreateChannel = true }
        case 3: MilestonesView(model: model)
        default: ClubSettingsView(model: model, club: club)
        }
    }
}

private struct ClubFeedView: View {
    @ObservedObject var model: CommunitiesModel
    let club: Club
    @State private var draft = ""
    @State private var announcement = false
    @State private var mediaID = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if model.canPublish {
                VStack(alignment: .leading, spacing: 6) {
                    TextField("Share something with the club", text: $draft, axis: .vertical)
                        .textFieldStyle(SwoloFieldStyle())
                        .lineLimit(2...6)
                    TextField("Photo media ID (optional)", text: $mediaID)
                        .textFieldStyle(SwoloFieldStyle())
                        .font(.caption)
                        .textInputAutocapitalization(.never)
                    HStack {
                        if model.canPublishAnnouncement {
                            Toggle("Announcement", isOn: $announcement)
                                .toggleStyle(.switch)
                        }
                        Spacer()
                        Button("Publish") {
                            Task {
                                let media = UUID(uuidString: mediaID.trimmingCharacters(in: .whitespaces))
                                if await model.createPost(
                                    body: draft,
                                    announcement: announcement,
                                    mediaIDs: media.map { [$0] } ?? []
                                ) {
                                    draft = ""
                                    mediaID = ""
                                    announcement = false
                                }
                            }
                        }
                        .buttonStyle(.borderedProminent).tint(SwoloPalette.paper).foregroundStyle(SwoloPalette.ink)
                        .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }
                .padding()
                .swoloCardSurface(cornerRadius: SwoloRadius.control)
            } else if !club.isMember {
                Text("Join this club to read and publish posts.").font(.footnote)
            }

            // A non-member already sees the join prompt, so do not claim the feed
            // is empty when it is actually closed to them.
            if model.clubPosts.isEmpty && club.isMember {
                SwoloEmptyState(
                    "No posts yet",
                    message: "Start the conversation with the first post.",
                    systemImage: "text.bubble"
                )
            }
            ForEach(model.clubPosts) { post in
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text(post.author?.displayName ?? "Member").font(.subheadline.bold())
                        if post.kind == "announcement" {
                            Text("ANNOUNCEMENT")
                                .font(SwoloType.meta)
                                .tracking(0.9)
                                .foregroundStyle(SwoloPalette.tan)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .overlay(
                                    RoundedRectangle(
                                        cornerRadius: SwoloRadius.chip,
                                        style: .continuous
                                    )
                                    .stroke(SwoloPalette.tan.opacity(0.45), lineWidth: 1)
                                )
                        }
                        Spacer()
                        Text(post.createdAt ?? "").font(.caption2).foregroundStyle(.secondary)
                    }
                    Text(post.body)
                    if let media = post.media, !media.isEmpty {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack {
                                ForEach(media) { item in
                                    if let raw = item.url, let url = URL(string: raw) {
                                        AsyncImage(url: url) { phase in
                                            if case .success(let image) = phase {
                                                image.resizable().scaledToFill()
                                            } else {
                                                Color.secondary.opacity(0.15)
                                            }
                                        }
                                        .frame(width: 180, height: 130)
                                        .clipShape(
                                            RoundedRectangle(
                                                cornerRadius: SwoloRadius.chip,
                                                style: .continuous
                                            )
                                        )
                                    }
                                }
                            }
                        }
                    }
                    HStack {
                        Button {
                            Task { await model.toggleReaction(post) }
                        } label: {
                            Label(
                                "\(post.reactionCount ?? 0)",
                                systemImage: post.viewerReacted == true ? "hand.thumbsup.fill" : "hand.thumbsup"
                            )
                        }
                        Button {
                            Task { await model.openPost(post) }
                        } label: {
                            Label("\(post.commentCount ?? 0)", systemImage: "bubble.right")
                        }
                    }
                    .font(.footnote)
                }
                .padding()
                .frame(maxWidth: .infinity, alignment: .leading)
                .swoloCardSurface(cornerRadius: SwoloRadius.control)
            }
        }
    }
}

private struct ClubMembersView: View {
    @ObservedObject var model: CommunitiesModel
    let club: Club
    @State private var showInvite = false

    private var assignableRoles: [String] {
        var roles = ["administrator", "organiser", "head_coach", "moderator", "ambassador", "member"]
        if club.viewerRole == "owner" { roles.append("owner") }
        return roles
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("\(club.memberCount) members").font(.headline)
                Spacer()
                if model.canManageMembers {
                    Button {
                        showInvite = true
                    } label: {
                        Label("Invite", systemImage: "person.badge.plus")
                    }
                }
            }

            if model.canManageMembers && !model.memberRequests.isEmpty {
                Text("Pending requests").font(.headline)
                ForEach(model.memberRequests) { request in
                    memberRow(request, pending: true)
                }
                Divider()
            }

            ForEach(model.clubMembers) { member in
                memberRow(member, pending: false)
            }
            if model.clubMembers.isEmpty {
                SwoloEmptyState(
                    "No members to show",
                    message: club.isMember
                        ? "Invite people from your connections."
                        : "Only members of this club can see the list.",
                    systemImage: "person.2"
                )
            }
        }
        .sheet(isPresented: $showInvite) {
            InviteMemberView { userID, role in
                await model.inviteMember(userID: userID, role: role)
            }
        }
    }

    private func memberRow(_ member: ClubMemberRecord, pending: Bool) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(member.user?.displayName ?? "Member").font(.subheadline.bold())
                    Text("@\(member.user?.username ?? "member") · \(member.role.replacingOccurrences(of: "_", with: " ")) · \(member.status)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                if member.isNewcomer == true {
                    Text("NEW")
                        .font(SwoloType.meta)
                        .tracking(0.9)
                        .foregroundStyle(SwoloPalette.tan)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .overlay(
                            RoundedRectangle(
                                cornerRadius: SwoloRadius.chip,
                                style: .continuous
                            )
                            .stroke(SwoloPalette.tan.opacity(0.45), lineWidth: 1)
                        )
                }
            }
            if let buddy = member.newcomerBuddy {
                Text("Buddy: \(buddy.displayName)").font(.caption)
            }
            if model.canManageMembers, let user = member.user, user.userId != club.organiser?.userId {
                HStack {
                    if pending {
                        Button("Accept") {
                            Task { await model.respondToRequest(member, accept: true) }
                        }
                        Button("Reject", role: .destructive) {
                            Task { await model.respondToRequest(member, accept: false) }
                        }
                    } else {
                        Menu("Role") {
                            ForEach(assignableRoles, id: \.self) { role in
                                Button(role.replacingOccurrences(of: "_", with: " ").capitalized) {
                                    Task { await model.setRole(member, role: role) }
                                }
                            }
                        }
                        Menu("Manage") {
                            Button("Suspend") {
                                Task { await model.setMemberState(member, state: "suspend") }
                            }
                            Button("Ban", role: .destructive) {
                                Task { await model.setMemberState(member, state: "ban") }
                            }
                            Button("Reinstate") {
                                Task { await model.setMemberState(member, state: "reinstate") }
                            }
                            Button("Remove", role: .destructive) {
                                Task { await model.setMemberState(member, state: "remove") }
                            }
                        }
                        if member.isNewcomer == true {
                            Menu("Newcomer buddy") {
                                let candidates = model.clubMembers.filter {
                                    $0.user != nil && ["ambassador", "organiser", "head_coach", "administrator"].contains($0.role)
                                }
                                if candidates.isEmpty {
                                    Text("Promote an ambassador first")
                                } else {
                                    ForEach(candidates) { candidate in
                                        if let buddy = candidate.user {
                                            Button(buddy.displayName) {
                                                Task { await model.assignBuddy(to: member, buddyID: buddy.userId) }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                .font(.footnote)
            }
        }
        .padding(.vertical, 4)
    }
}

private struct ClubChannelsView: View {
    @ObservedObject var model: CommunitiesModel
    let club: Club
    let onCreate: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Channels").font(.headline)
                Spacer()
                if model.canManageChannels {
                    Button("New channel", action: onCreate)
                }
            }
            Text("Channel visibility follows your club membership and role. The server decides access.")
                .font(.footnote)
                .foregroundStyle(.secondary)
            if model.clubChannels.isEmpty {
                SwoloEmptyState(
                    "No channels yet",
                    message: "A channel appears when the club creates one.",
                    systemImage: "number"
                )
            }
            ForEach(model.clubChannels) { channel in
                Button {
                    Task { await model.openChannel(channel) }
                } label: {
                    HStack {
                        Image(systemName: channelIcon(channel.kind))
                        VStack(alignment: .leading) {
                            Text(channel.name).font(.subheadline.bold())
                            Text("\(channel.kind.replacingOccurrences(of: "_", with: " ")) · \(channel.visibility.replacingOccurrences(of: "_", with: " "))")
                                .font(.caption)
                                .foregroundStyle(.secondary)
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

    private func channelIcon(_ kind: String) -> String {
        switch kind {
        case "announcements": return "megaphone"
        case "organisers": return "lock.shield"
        case "event": return "calendar"
        case "introductions": return "hand.wave"
        default: return "bubble.left.and.bubble.right"
        }
    }
}

private struct MilestonesView: View {
    @ObservedObject var model: CommunitiesModel

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Community milestones").font(.headline)
            if model.milestones.isEmpty {
                SwoloEmptyState(
                    "No milestones yet",
                    message: "They appear as the club takes part together.",
                    systemImage: "rosette"
                )
            }
            ForEach(model.milestones) { milestone in
                HStack(alignment: .top, spacing: 10) {
                    Image(systemName: "rosette")
                    VStack(alignment: .leading, spacing: 3) {
                        Text(milestone.title ?? milestone.kind.replacingOccurrences(of: "_", with: " ").capitalized)
                            .font(.subheadline.bold())
                        if let description = milestone.description { Text(description).font(.footnote) }
                        Text(milestone.achievedAt).font(.caption2).foregroundStyle(.secondary)
                    }
                }
                .padding()
                .frame(maxWidth: .infinity, alignment: .leading)
                .swoloCardSurface(cornerRadius: SwoloRadius.control)
            }
        }
    }
}

private struct ClubSettingsView: View {
    @ObservedObject var model: CommunitiesModel
    let club: Club
    @State private var name: String
    @State private var description: String
    @State private var privacy: String
    @State private var city: String
    @State private var area: String
    @State private var rules: String
    @State private var welcome: String
    @State private var beginnerFriendly: Bool
    @State private var allAbilities: Bool
    @State private var activityIDs: Set<UUID>
    @State private var avatarMediaID = ""
    @State private var venueIDs: String
    @State private var trainerIDs: String

    init(model: CommunitiesModel, club: Club) {
        self.model = model
        self.club = club
        _name = State(initialValue: club.name)
        _description = State(initialValue: club.description ?? "")
        _privacy = State(initialValue: club.privacyMode)
        _city = State(initialValue: club.operatingCity ?? "")
        _area = State(initialValue: club.operatingArea ?? "")
        _rules = State(initialValue: club.rules?.body ?? "")
        _welcome = State(initialValue: club.welcomeMessage ?? "")
        _beginnerFriendly = State(initialValue: club.beginnerFriendly ?? false)
        _allAbilities = State(initialValue: club.allAbilitiesWelcome ?? false)
        _activityIDs = State(initialValue: Set((club.activities ?? []).map(\.id)))
        _venueIDs = State(initialValue: (club.venues ?? []).map(\.id.uuidString).joined(separator: ","))
        _trainerIDs = State(initialValue: (club.trainers ?? []).map(\.userId.uuidString).joined(separator: ","))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if club.can("club.manage") {
                Text("Club settings").font(.headline)
                TextField("Name", text: $name).textFieldStyle(SwoloFieldStyle())
                TextField("Description", text: $description, axis: .vertical)
                    .textFieldStyle(SwoloFieldStyle())
                    .lineLimit(2...5)
                Picker("Privacy", selection: $privacy) {
                    Text("Public").tag("public")
                    Text("Private").tag("private")
                    Text("Invitation only").tag("invite_only")
                    Text("Approval required").tag("approval_required")
                }
                TextField("Town or city", text: $city).textFieldStyle(SwoloFieldStyle())
                TextField("Operating area", text: $area).textFieldStyle(SwoloFieldStyle())
                Text("Activity categories").font(.subheadline.bold())
                ForEach(model.taxonomy.prefix(40)) { activity in
                    Button {
                        if activityIDs.contains(activity.id) {
                            activityIDs.remove(activity.id)
                        } else {
                            activityIDs.insert(activity.id)
                        }
                    } label: {
                        HStack {
                            Text(activity.name).foregroundStyle(.primary)
                            Spacer()
                            if activityIDs.contains(activity.id) {
                                Image(systemName: "checkmark")
                            }
                        }
                    }
                }
                TextField("Rules", text: $rules, axis: .vertical)
                    .textFieldStyle(SwoloFieldStyle())
                    .lineLimit(2...6)
                TextField("New member welcome", text: $welcome, axis: .vertical)
                    .textFieldStyle(SwoloFieldStyle())
                    .lineLimit(2...4)
                TextField("Profile image media ID", text: $avatarMediaID)
                    .textFieldStyle(SwoloFieldStyle())
                    .textInputAutocapitalization(.never)
                TextField("Venue IDs, comma separated", text: $venueIDs)
                    .textFieldStyle(SwoloFieldStyle())
                TextField("Trainer user IDs, comma separated", text: $trainerIDs)
                    .textFieldStyle(SwoloFieldStyle())
                Toggle("Beginner friendly", isOn: $beginnerFriendly)
                Toggle("All abilities welcome", isOn: $allAbilities)
                Button("Save club settings") {
                    Task {
                        await model.updateClub(
                            name: name,
                            description: description,
                            privacy: privacy,
                            city: city,
                            area: area,
                            rules: rules,
                            welcome: welcome,
                            beginnerFriendly: beginnerFriendly,
                            allAbilities: allAbilities,
                            activityIDs: Array(activityIDs),
                            avatarMediaID: UUID(uuidString: avatarMediaID.trimmingCharacters(in: .whitespaces)),
                            venueIDs: parseIDs(venueIDs),
                            trainerIDs: parseIDs(trainerIDs)
                        )
                    }
                }
                .buttonStyle(.borderedProminent).tint(SwoloPalette.paper).foregroundStyle(SwoloPalette.ink)
                .disabled(activityIDs.isEmpty)
            } else {
                Text("Only club managers can change these settings.").font(.footnote)
            }

            if model.canManageRoles && !model.permissions.isEmpty {
                Divider()
                Text("Role permissions").font(.headline)
                Text("Owner permissions cannot be reduced. Changes are enforced by the backend.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                ForEach(model.permissions.filter { $0.role != "owner" }) { permission in
                    Toggle(
                        "\(permission.role.replacingOccurrences(of: "_", with: " ").capitalized) · \(permission.permissionKey)",
                        isOn: Binding(
                            get: { permission.allowed },
                            set: { _ in model.togglePermission(permission) }
                        )
                    )
                    .font(.footnote)
                }
                Button("Save permissions") {
                    Task { await model.savePermissions() }
                }
                .buttonStyle(.bordered)
            }

            Divider()
            Text("Your role").font(.headline)
            Text((club.viewerRole ?? "visitor").replacingOccurrences(of: "_", with: " ").capitalized)
            if let permissions = club.viewerPermissions, !permissions.isEmpty {
                Text(permissions.sorted().joined(separator: "\n"))
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private func parseIDs(_ value: String) -> [UUID] {
        value.split(separator: ",")
            .compactMap { UUID(uuidString: $0.trimmingCharacters(in: .whitespaces)) }
    }
}

// MARK: - Post and channel detail

private struct PostDetailView: View {
    @ObservedObject var model: CommunitiesModel
    let post: CommunityPost
    @Environment(\.dismiss) private var dismiss
    @State private var comment = ""

    private var currentPost: CommunityPost {
        model.clubPosts.first { $0.id == post.id } ?? post
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Text(currentPost.author?.displayName ?? "Member").font(.headline)
                        Spacer()
                        Text(currentPost.createdAt ?? "").font(.caption).foregroundStyle(.secondary)
                    }
                    Text(currentPost.body)
                    Button {
                        Task { await model.toggleReaction(currentPost) }
                    } label: {
                        Label(
                            "\(currentPost.reactionCount ?? 0) reactions",
                            systemImage: currentPost.viewerReacted == true ? "hand.thumbsup.fill" : "hand.thumbsup"
                        )
                    }
                    .font(.footnote)
                    Divider()
                    Text("Comments").font(.headline)
                    if model.comments.isEmpty {
                        SwoloEmptyState(
                            "No comments yet",
                            message: "Be the first to reply.",
                            systemImage: "bubble.left"
                        )
                    }
                    ForEach(model.comments) { comment in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(comment.author?.displayName ?? "Member").font(.subheadline.bold())
                            Text(comment.body)
                            Text(comment.createdAt ?? "").font(.caption2).foregroundStyle(.secondary)
                        }
                        .padding(.vertical, 4)
                    }
                    HStack {
                        TextField("Add a comment", text: $comment)
                            .textFieldStyle(SwoloFieldStyle())
                        Button("Send") {
                            Task {
                                if await model.addComment(body: comment) { comment = "" }
                            }
                        }
                        .disabled(comment.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }
                .padding()
            }
            .navigationTitle("Post")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Close") { model.selectedPost = nil; dismiss() }
                }
            }
            .task { await model.openPost(post) }
        }
    }
}

private struct ChannelView: View {
    @ObservedObject var model: CommunitiesModel
    let channel: CommunityChannel
    let crew: Bool
    @Environment(\.dismiss) private var dismiss
    @State private var draft = ""

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 8) {
                            if model.messages.isEmpty {
                                SwoloEmptyState(
                                    "No messages yet",
                                    message: "Start the conversation.",
                                    systemImage: "bubble.left.and.bubble.right"
                                )
                            }
                            ForEach(model.messages) { message in
                                VStack(alignment: .leading, spacing: 2) {
                                    HStack {
                                        Text(message.sender?.displayName ?? "Member")
                                            .font(.caption.bold())
                                        Spacer()
                                        Text(message.createdAt ?? "")
                                            .font(.caption2)
                                            .foregroundStyle(.secondary)
                                    }
                                    Text(message.body ?? "")
                                    if message.kind == "system" {
                                        Text("System message").font(.caption2).foregroundStyle(.secondary)
                                    }
                                }
                                .padding(10)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .swoloCardSurface(cornerRadius: SwoloRadius.control)
                                .id(message.id)
                            }
                        }
                        .padding()
                    }
                    .onChange(of: model.messages.count) { _, _ in
                        if let last = model.messages.last { proxy.scrollTo(last.id, anchor: .bottom) }
                    }
                }
                Divider()
                HStack {
                    TextField("Message", text: $draft, axis: .vertical)
                        .textFieldStyle(SwoloFieldStyle())
                        .lineLimit(1...4)
                    Button("Send") {
                        Task {
                            let sent: Bool
                            if crew {
                                sent = await model.addCrewChannelMessage(draft)
                            } else {
                                sent = await model.addChannelMessage(draft)
                            }
                            if sent { draft = "" }
                        }
                    }
                    .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
                .padding()
            }
            .navigationTitle(channel.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Close") {
                        if crew { model.selectedCrewChannel = nil } else { model.selectedChannel = nil }
                        dismiss()
                    }
                }
            }
            .task {
                if crew {
                    await model.openCrewChannel(channel)
                } else {
                    await model.openChannel(channel)
                }
            }
        }
    }
}

// MARK: - Create and invite sheets

struct CreateClubView: View {
    @ObservedObject var model: CommunitiesModel
    let taxonomy: [CommunityActivity]
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var description = ""
    @State private var privacy = "public"
    @State private var activityIDs: Set<UUID> = []
    @State private var city = ""
    @State private var area = ""
    @State private var rules = ""
    @State private var welcome = ""
    @State private var beginnerFriendly = true
    @State private var allAbilities = true
    @State private var contactEmail = ""
    @State private var website = ""
    @State private var avatarMediaID = ""
    @State private var venueIDs = ""
    @State private var trainerIDs = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("Club") {
                    TextField("Name", text: $name)
                    TextField("Description", text: $description, axis: .vertical)
                        .lineLimit(3...8)
                    Picker("Privacy", selection: $privacy) {
                        Text("Public").tag("public")
                        Text("Private").tag("private")
                        Text("Invitation only").tag("invite_only")
                        Text("Approval required").tag("approval_required")
                    }
                }
                Section("Activity categories") {
                    Text("Choose one or more activities this club is for.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    ForEach(taxonomy.prefix(40)) { activity in
                        Button {
                            if activityIDs.contains(activity.id) {
                                activityIDs.remove(activity.id)
                            } else {
                                activityIDs.insert(activity.id)
                            }
                        } label: {
                            HStack {
                                Text(activity.name).foregroundStyle(.primary)
                                Spacer()
                                if activityIDs.contains(activity.id) {
                                    Image(systemName: "checkmark")
                                }
                            }
                        }
                    }
                }
                Section("Area") {
                    TextField("Town or city", text: $city)
                    TextField("Operating area", text: $area)
                }
                Section("Welcome and rules") {
                    TextField("Welcome message", text: $welcome, axis: .vertical)
                    TextField("Club rules", text: $rules, axis: .vertical)
                    Toggle("Beginner friendly", isOn: $beginnerFriendly)
                    Toggle("All abilities welcome", isOn: $allAbilities)
                }
                Section("Image, venues and trainers") {
                    TextField("Profile image media ID (optional)", text: $avatarMediaID)
                        .textInputAutocapitalization(.never)
                    TextField("Venue IDs, comma separated (optional)", text: $venueIDs)
                        .textInputAutocapitalization(.never)
                    TextField("Trainer user IDs, comma separated (optional)", text: $trainerIDs)
                        .textInputAutocapitalization(.never)
                }
                Section("Contact") {
                    TextField("Contact email", text: $contactEmail)
                        .textInputAutocapitalization(.never)
                        .keyboardType(.emailAddress)
                    TextField("Website", text: $website)
                        .textInputAutocapitalization(.never)
                        .keyboardType(.URL)
                }
            }
            .swoloPlainSurface()
            .navigationTitle("Create club")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Create") {
                        guard !activityIDs.isEmpty else { return }
                        Task {
                            let created = await model.createClub(
                                name: name,
                                description: description,
                                privacy: privacy,
                                activityIDs: Array(activityIDs),
                                city: city,
                                area: area,
                                rules: rules,
                                welcome: welcome,
                                beginnerFriendly: beginnerFriendly,
                                allAbilities: allAbilities,
                                contactEmail: contactEmail,
                                website: website,
                                avatarMediaID: UUID(uuidString: avatarMediaID.trimmingCharacters(in: .whitespaces)),
                                venueIDs: parseIDs(venueIDs),
                                trainerIDs: parseIDs(trainerIDs)
                            )
                            if created { dismiss() }
                        }
                    }
                    .disabled(
                        model.busy
                            || name.trimmingCharacters(in: .whitespaces).isEmpty
                            || description.trimmingCharacters(in: .whitespaces).isEmpty
                            || activityIDs.isEmpty
                    )
                }
            }
        }
    }

    private func parseIDs(_ value: String) -> [UUID] {
        value.split(separator: ",")
            .compactMap { UUID(uuidString: $0.trimmingCharacters(in: .whitespaces)) }
    }
}

struct CreateCrewView: View {
    @ObservedObject var model: CommunitiesModel
    let taxonomy: [CommunityActivity]
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var description = ""
    @State private var activityID: UUID?
    @State private var clubID = ""
    @State private var joinPolicy = "request"
    @State private var welcome = ""
    @State private var beginnerFriendly = true
    @State private var allAbilities = true

    var body: some View {
        NavigationStack {
            Form {
                Section("Crew") {
                    TextField("Name", text: $name)
                    TextField("Description", text: $description, axis: .vertical)
                    Picker("Activity", selection: $activityID) {
                        Text("Choose").tag(Optional<UUID>.none)
                        ForEach(taxonomy.prefix(80)) { activity in
                            Text(activity.name).tag(Optional(activity.id))
                        }
                    }
                    Picker("Joining", selection: $joinPolicy) {
                        Text("Request to join").tag("request")
                        Text("Invitation only").tag("invite_only")
                    }
                    TextField("Optional club ID", text: $clubID)
                        .textInputAutocapitalization(.never)
                }
                Section("Welcome") {
                    TextField("Welcome message", text: $welcome, axis: .vertical)
                    Toggle("Beginner friendly", isOn: $beginnerFriendly)
                    Toggle("All abilities welcome", isOn: $allAbilities)
                }
            }
            .swoloPlainSurface()
            .navigationTitle("Create crew")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Create") {
                        guard let activityID else { return }
                        Task {
                            let created = await model.createCrew(
                                name: name,
                                description: description,
                                activityID: activityID,
                                clubID: UUID(uuidString: clubID.trimmingCharacters(in: .whitespaces)),
                                joinPolicy: joinPolicy,
                                welcome: welcome,
                                beginnerFriendly: beginnerFriendly,
                                allAbilities: allAbilities
                            )
                            if created { dismiss() }
                        }
                    }
                    .disabled(model.busy || name.trimmingCharacters(in: .whitespaces).isEmpty || activityID == nil)
                }
            }
        }
    }
}

struct InviteMemberView: View {
    let onInvite: (UUID, String) async -> Bool
    @Environment(\.dismiss) private var dismiss
    @State private var userID = ""
    @State private var role = "member"
    @State private var busy = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Member") {
                    TextField("Member user ID", text: $userID)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    Picker("Role", selection: $role) {
                        ForEach(
                            ["member", "ambassador", "moderator", "head_coach", "organiser", "administrator"],
                            id: \.self
                        ) { role in
                            Text(role.replacingOccurrences(of: "_", with: " ").capitalized).tag(role)
                        }
                    }
                }
                Text("Invitations expire after 14 days. The backend checks your permission to manage members.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            .swoloPlainSurface()
            .navigationTitle("Invite member")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Invite") {
                        guard let id = UUID(uuidString: userID.trimmingCharacters(in: .whitespaces)) else { return }
                        Task {
                            busy = true
                            let sent = await onInvite(id, role)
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

struct CreateChannelView: View {
    let onCreate: (String, String, String, String, [String]) async -> Bool
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var kind = "general"
    @State private var visibility = "members"
    @State private var description = ""
    @State private var roles: Set<String> = []
    @State private var busy = false

    private let allRoles = ["administrator", "organiser", "head_coach", "moderator", "ambassador", "member"]

    var body: some View {
        NavigationStack {
            Form {
                Section("Channel") {
                    TextField("Name", text: $name)
                    Picker("Kind", selection: $kind) {
                        ForEach(
                            ["general", "announcements", "activity", "organisers", "event", "introductions", "member_created"],
                            id: \.self
                        ) { kind in
                            Text(kind.replacingOccurrences(of: "_", with: " ").capitalized).tag(kind)
                        }
                    }
                    Picker("Visibility", selection: $visibility) {
                        Text("All members").tag("members")
                        Text("Restricted roles").tag("role_restricted")
                    }
                    TextField("Description", text: $description, axis: .vertical)
                }
                if visibility == "role_restricted" {
                    Section("Allowed roles") {
                        ForEach(allRoles, id: \.self) { role in
                            Button {
                                if roles.contains(role) { roles.remove(role) } else { roles.insert(role) }
                            } label: {
                                HStack {
                                    Text(role.replacingOccurrences(of: "_", with: " ").capitalized)
                                    Spacer()
                                    if roles.contains(role) { Image(systemName: "checkmark") }
                                }
                            }
                            .foregroundStyle(.primary)
                        }
                    }
                }
            }
            .swoloPlainSurface()
            .navigationTitle("New channel")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Create") {
                        Task {
                            busy = true
                            let created = await onCreate(name, kind, visibility, description, Array(roles))
                            busy = false
                            if created { dismiss() }
                        }
                    }
                    .disabled(busy || name.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
    }
}
