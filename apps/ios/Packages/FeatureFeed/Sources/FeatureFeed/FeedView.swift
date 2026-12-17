import PhotosUI
import AVKit
import SwoloSession
import SwoloUI
import SwiftUI

@MainActor
public struct FeedView: View {
    @StateObject private var store: FeedStore
    @State private var composerText = ""
    @State private var venueText = ""
    @State private var clubText = ""
    @State private var crewText = ""
    @State private var eventText = ""
    @State private var activityText = ""
    @State private var hashtagsText = ""
    @State private var mentionsText = ""
    @State private var isComposerPresented = false
    @State private var selection: [PhotosPickerItem] = []
    @State private var selectedData: [(Data, String)] = []
    @State private var commentsPost: SocialPost?
    @State private var sharePost: SocialPost?
    @State private var showTopics = false
    @State private var topicKind = "clubs"
    @State private var topicId = ""

    public init(baseURL: URL, session: SessionManager, clientVersion: String, viewerId: UUID) {
        _store = StateObject(wrappedValue: FeedStore(
            baseURL: baseURL,
            session: session,
            clientVersion: clientVersion,
            viewerId: viewerId
        ))
    }

    public var body: some View {
        NavigationStack {
            ZStack {
                SwoloCanvasBackground()
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 14) {
                        SwoloHeader("Feed", eyebrow: "Your community") {
                            headerActions
                        }
                        scopeRow
                        if !["home", "following"].contains(store.scope) {
                            Text("Topic feed: \(store.scope)")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textTertiary)
                        }
                        if let error = store.error {
                            SwoloNotice(error, isError: true)
                        }
                        feedContent
                    }
                    .padding(.horizontal, SwoloMetrics.screenPadding)
                    .padding(.top, 8)
                }
                .refreshable { await store.load() }
            }
            .toolbar(.hidden, for: .navigationBar)
            .onChange(of: store.scope) { Task { await store.load() } }
            .task { await store.load() }
            .sheet(isPresented: $showTopics) {
                topicSheet
            }
            .sheet(isPresented: $isComposerPresented) {
                composer
            }
            .sheet(item: $commentsPost) { post in
                CommentsSheet(store: store, post: post)
            }
            .sheet(item: $sharePost) { post in
                ShareSheet(store: store, post: post)
            }
            .overlay(alignment: .bottom) {
                if let notice = store.notice {
                    Text(notice)
                        .font(SwoloType.caption)
                        .foregroundStyle(SwoloPalette.textPrimary)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .background(
                            SwoloPalette.inkElevated,
                            in: RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                        )
                        .overlay(
                            RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                                .stroke(SwoloPalette.hairlineStrong, lineWidth: 1)
                        )
                        .padding(.horizontal, SwoloMetrics.screenPadding)
                        .onTapGesture { store.notice = nil }
                }
            }
        }
    }

    // MARK: - Header and filters

    private var headerActions: some View {
        HStack(spacing: 8) {
            Menu {
                Button("Home") { Task { await store.openScope("home") } }
                Button("Following") { Task { await store.openScope("following") } }
                Button("Saved posts") { Task { await store.openScope("saved") } }
                Button("Club feed") { topicKind = "clubs"; showTopics = true }
                Button("Crew feed") { topicKind = "crews"; showTopics = true }
                Button("Venue feed") { topicKind = "venues"; showTopics = true }
                Button("Profile feed") { topicKind = "users"; showTopics = true }
                Button("Event posts") { topicKind = "events"; showTopics = true }
            } label: {
                FeedHeaderPill(systemImage: "line.3.horizontal")
            }
            .accessibilityLabel("Feeds")
            Button {
                isComposerPresented = true
            } label: {
                FeedHeaderPill(systemImage: "plus", filled: true)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("New post")
        }
    }

    private var scopeRow: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                SwoloChip(
                    "For you",
                    systemImage: "sparkles",
                    selected: store.scope == "home"
                ) {
                    store.scope = "home"
                }
                SwoloChip(
                    "Following",
                    systemImage: "person.2",
                    selected: store.scope == "following"
                ) {
                    store.scope = "following"
                }
                SwoloChip(
                    "Saved",
                    systemImage: "bookmark",
                    selected: store.scope == "saved"
                ) {
                    Task { await store.openScope("saved") }
                }
                if !["home", "following", "saved"].contains(store.scope) {
                    SwoloChip("Topic", systemImage: "square.grid.2x2", selected: true) {}
                }
            }
        }
    }

    @ViewBuilder
    private var feedContent: some View {
        if store.loading && store.posts.isEmpty {
            SwoloLoading()
        } else if store.posts.isEmpty {
            SwoloEmptyState(
                "Your feed is quiet",
                message: "Follow people, join a club or open a topic feed to see posts here.",
                systemImage: "square.grid.2x2"
            )
        } else {
            ForEach(store.posts) { post in
                PostCard(
                    post: post,
                    onReact: { Task { await store.react(post) } },
                    onComment: { commentsPost = post },
                    onSave: { Task { await store.save(post) } },
                    onShare: { sharePost = post },
                    onDelete: { Task { await store.delete(post) } },
                    onHide: { Task { await store.hide(post) } },
                    onReport: { Task { await store.report(post) } },
                    onMute: { if let author = post.author { Task { await store.mute(author: author) } } },
                    onBlock: { if let author = post.author { Task { await store.block(author: author) } } }
                )
                .onAppear {
                    if post.id == store.posts.last?.id { Task { await store.loadMore() } }
                }
            }
        }
    }

    // MARK: - Topic feed sheet

    private var topicSheet: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    SwoloHeader("Open feed", eyebrow: "Topic")
                    SwoloCard {
                        TextField("\(topicKind.capitalized) ID", text: $topicId)
                            .textInputAutocapitalization(.never)
                            .textFieldStyle(SwoloFieldStyle())
                        Text("The backend checks membership or audience before returning any post or media.")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textTertiary)
                    }
                }
                .padding(SwoloMetrics.screenPadding)
            }
            .swoloCanvas()
            .navigationTitle("Open feed")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { showTopics = false }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Open") {
                        guard UUID(uuidString: topicId) != nil else { return }
                        let path = "\(topicKind)/\(topicId)"
                        showTopics = false
                        Task { await store.openScope(path) }
                    }
                    .disabled(UUID(uuidString: topicId) == nil)
                }
            }
        }
        .preferredColorScheme(.dark)
    }

    // MARK: - Composer

    private var composer: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    SwoloHeader("New post", eyebrow: "Feed")
                    SwoloCard {
                        TextField("What did you train today?", text: $composerText, axis: .vertical)
                            .lineLimit(3...8)
                            .font(SwoloType.body)
                            .foregroundStyle(SwoloPalette.textPrimary)
                            .padding(16)
                            .background(
                                RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                                    .fill(SwoloPalette.inkRaised)
                            )
                            .overlay(
                                RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                                    .stroke(SwoloPalette.hairline, lineWidth: 1)
                            )
                    }
                    SwoloCard {
                        Text("Visibility")
                            .font(SwoloType.label)
                            .foregroundStyle(SwoloPalette.textSecondary)
                        Picker("Who can see this", selection: $store.visibility) {
                            Text("Everyone").tag("public")
                            Text("Followers").tag("followers")
                            Text("Connections").tag("connections")
                            Text("Club only").tag("club")
                            Text("Crew only").tag("crew")
                            Text("Event only").tag("event")
                        }
                        .pickerStyle(.menu)
                        .tint(SwoloPalette.textPrimary)
                    }
                    SwoloCard {
                        Text("Photos")
                            .font(SwoloType.label)
                            .foregroundStyle(SwoloPalette.textSecondary)
                        PhotosPicker(
                            selection: $selection,
                            maxSelectionCount: 4,
                            matching: .any(of: [.images, .videos])
                        ) {
                            Label(
                                "Add up to four photos or videos",
                                systemImage: "photo.on.rectangle"
                            )
                            .font(SwoloType.label)
                            .foregroundStyle(SwoloPalette.textPrimary)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 8)
                            .overlay(
                                Capsule().stroke(SwoloPalette.hairlineStrong, lineWidth: 1)
                            )
                        }
                        .onChange(of: selection) {
                            Task {
                                var loaded: [(Data, String)] = []
                                for item in selection {
                                    if let data = try? await item.loadTransferable(type: Data.self) {
                                        loaded.append((data, item.supportedContentTypes.first?.preferredMIMEType ?? "image/jpeg"))
                                    }
                                }
                                selectedData = loaded
                            }
                        }
                        ForEach(Array(selectedData.enumerated()), id: \.offset) { _, item in
                            Text("\(item.1) · \(item.0.count / 1024) KB")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textTertiary)
                        }
                    }
                    SwoloCard {
                        Text("Tags")
                            .font(SwoloType.label)
                            .foregroundStyle(SwoloPalette.textSecondary)
                        TextField("Venue ID (optional)", text: $venueText)
                            .textInputAutocapitalization(.never)
                            .textFieldStyle(SwoloFieldStyle())
                        TextField("Activity ID (optional)", text: $activityText)
                            .textInputAutocapitalization(.never)
                            .textFieldStyle(SwoloFieldStyle())
                        if store.visibility == "club" {
                            TextField("Club ID (required)", text: $clubText)
                                .textInputAutocapitalization(.never)
                                .textFieldStyle(SwoloFieldStyle())
                        }
                        if store.visibility == "crew" {
                            TextField("Crew ID (required)", text: $crewText)
                                .textInputAutocapitalization(.never)
                                .textFieldStyle(SwoloFieldStyle())
                        }
                        if store.visibility == "event" {
                            TextField("Event ID (required)", text: $eventText)
                                .textInputAutocapitalization(.never)
                                .textFieldStyle(SwoloFieldStyle())
                        }
                        TextField("Hashtags, comma separated", text: $hashtagsText)
                            .textInputAutocapitalization(.never)
                            .textFieldStyle(SwoloFieldStyle())
                        TextField("Mentioned member IDs, comma separated", text: $mentionsText)
                            .textInputAutocapitalization(.never)
                            .textFieldStyle(SwoloFieldStyle())
                    }
                    if !store.uploadProgress.isEmpty {
                        SwoloCard {
                            Text(store.uploadProgress)
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                        }
                    }
                    SwoloNotice(
                        "Posts are checked by the baseline moderation filter before publication. Media is only published after processing and approval."
                    )
                }
                .padding(SwoloMetrics.screenPadding)
            }
            .swoloCanvas()
            .navigationTitle("New post")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { isComposerPresented = false }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(store.publishing ? "Posting…" : "Post") {
                        Task {
                            let club = UUID(uuidString: clubText)
                            let crew = UUID(uuidString: crewText)
                            let event = UUID(uuidString: eventText)
                            if store.visibility == "club" && club == nil {
                                store.error = "Enter a valid club ID for a club-only post."
                                return
                            }
                            if store.visibility == "crew" && crew == nil {
                                store.error = "Enter a valid crew ID for a crew-only post."
                                return
                            }
                            if store.visibility == "event" && event == nil {
                                store.error = "Enter a valid event ID for an event-only post."
                                return
                            }
                            let tags = hashtagsText
                                .split(whereSeparator: { $0 == "," || $0 == " " })
                                .map { String($0).trimmingCharacters(in: CharacterSet(charactersIn: "#")) }
                                .filter { !$0.isEmpty }
                            let mentions = mentionsText
                                .split(separator: ",")
                                .compactMap { UUID(uuidString: String($0).trimmingCharacters(in: .whitespaces)) }
                            let ok = await store.publish(
                                body: composerText,
                                media: selectedData,
                                venueId: UUID(uuidString: venueText),
                                clubId: club,
                                crewId: crew,
                                eventId: event,
                                activityNodeId: UUID(uuidString: activityText),
                                hashtags: tags,
                                mentionUserIds: mentions
                            )
                            if ok {
                                composerText = ""
                                venueText = ""
                                clubText = ""
                                crewText = ""
                                eventText = ""
                                activityText = ""
                                hashtagsText = ""
                                mentionsText = ""
                                selection = []
                                selectedData = []
                                isComposerPresented = false
                            }
                        }
                    }
                    .disabled(store.publishing || (composerText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && selectedData.isEmpty))
                }
            }
        }
        .preferredColorScheme(.dark)
    }
}

// MARK: - Reference chrome

/// Header control in the shared square language.
private struct FeedHeaderPill: View {
    let systemImage: String
    var filled: Bool = false

    var body: some View {
        Image(systemName: systemImage)
            .swoloFont(15, weight: .semibold)
            .foregroundStyle(filled ? SwoloPalette.textInverse : SwoloPalette.textPrimary)
            .frame(width: 44, height: 44)
            .background(filled ? SwoloPalette.paper : Color.clear)
            .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                    .stroke(filled ? Color.clear : SwoloPalette.hairlineStrong, lineWidth: 1)
            )
    }
}

// MARK: - Post card

@MainActor
private struct PostCard: View {
    let post: SocialPost
    let onReact: () -> Void
    let onComment: () -> Void
    let onSave: () -> Void
    let onShare: () -> Void
    let onDelete: () -> Void
    let onHide: () -> Void
    let onReport: () -> Void
    let onMute: () -> Void
    let onBlock: () -> Void

    var body: some View {
        SwoloCard(padding: 16) {
            authorRow
            if !post.body.isEmpty {
                Text(post.body)
                    .font(SwoloType.body)
                    .foregroundStyle(SwoloPalette.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if !post.hashtags.isEmpty {
                Text(post.hashtags.map { "#\($0)" }.joined(separator: " "))
                    .font(SwoloType.caption)
                    .foregroundStyle(SwoloPalette.accent)
            }
            mediaSection
            Rectangle()
                .fill(SwoloPalette.hairline)
                .frame(height: 1)
            actionRow
        }
        .contextMenu {
            if post.author != nil {
                Button("Remove my post", role: .destructive, action: onDelete)
            }
        }
    }

    private var authorRow: some View {
        HStack(spacing: 10) {
            Button {
                guard let username = post.author?.username else { return }
                NotificationCenter.default.post(
                    name: .swoloOpenMember,
                    object: SwoloMemberLink(username: username)
                )
            } label: {
                HStack(spacing: 10) {
                    SwoloAvatar(url: post.author?.avatarUrl, size: 40)
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 4) {
                            Text(post.author?.displayName ?? "SWOLO member")
                                .font(SwoloType.headline)
                                .foregroundStyle(SwoloPalette.textPrimary)
                                .lineLimit(1)
                            if post.author?.verifiedProfessional == true {
                                Image(systemName: "checkmark.seal.fill")
                                    .swoloFont(11, weight: .semibold)
                                    .foregroundStyle(SwoloPalette.accent)
                            }
                        }
                        Text("@\(post.author?.username ?? "member") · \(post.createdAt.formatted(.relative(presentation: .numeric)))")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                            .lineLimit(1)
                    }
                }
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Open \(post.author?.displayName ?? "member") profile")
            Spacer(minLength: 8)
            Menu {
                if post.author?.muted == true {
                    Text("Muted")
                }
                Button("Hide post", action: onHide)
                Button("Report", action: onReport)
                if let author = post.author {
                    Button("Mute \(author.displayName)", action: onMute)
                    Button("Block \(author.displayName)", role: .destructive, action: onBlock)
                }
            } label: {
                Image(systemName: "ellipsis")
                    .swoloFont(14, weight: .semibold)
                    .foregroundStyle(SwoloPalette.textSecondary)
                    .frame(width: 32, height: 32)
                    .background(SwoloPalette.glass)
                    .clipShape(Circle())
            }
            .accessibilityLabel("Post options")
        }
    }

    @ViewBuilder
    private var mediaSection: some View {
        if post.media.count == 1, let media = post.media.first, let url = media.url {
            mediaView(media, url: url)
        } else if !post.media.isEmpty {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(post.media) { media in
                        if let url = media.url {
                            mediaView(media, url: url).frame(width: 230, height: 230)
                        }
                    }
                }
            }
        }
    }

    private var actionRow: some View {
        HStack(spacing: 8) {
            actionPill(
                post.viewerReacted ? "heart.fill" : "heart",
                "\(post.reactionTotal)",
                active: post.viewerReacted,
                action: onReact
            )
            actionPill("bubble.right", "\(post.commentCount)", action: onComment)
            actionPill("square.and.arrow.up", "\(post.sharedCount)", action: onShare)
            Spacer(minLength: 4)
            Button(action: onSave) {
                Image(systemName: post.viewerSaved ? "bookmark.fill" : "bookmark")
                    .swoloFont(13, weight: .semibold)
                    .foregroundStyle(
                        post.viewerSaved ? SwoloPalette.textInverse : SwoloPalette.textSecondary
                    )
                    .frame(width: 36, height: 34)
                    .background(post.viewerSaved ? SwoloPalette.paper : Color.clear)
                    .clipShape(
                        RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                    )
                    .overlay(
                        RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                            .stroke(
                                post.viewerSaved ? Color.clear : SwoloPalette.hairlineStrong,
                                lineWidth: 1
                            )
                    )
            }
            .buttonStyle(.plain)
            .accessibilityLabel(post.viewerSaved ? "Remove saved post" : "Save post")
        }
    }

    private func actionPill(
        _ systemImage: String,
        _ count: String,
        active: Bool = false,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: systemImage)
                    .swoloFont(12, weight: .semibold)
                Text(count)
                    .font(SwoloType.label)
            }
            .foregroundStyle(active ? SwoloPalette.textInverse : SwoloPalette.textSecondary)
            .padding(.horizontal, 12)
            .frame(height: 34)
            .background(active ? SwoloPalette.paper : Color.clear)
            .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                    .stroke(active ? Color.clear : SwoloPalette.hairlineStrong, lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private func mediaView(_ media: PostMedia, url: URL) -> some View {
        if media.isVideo, let playback = media.playbackUrl {
            VideoPlayer(player: AVPlayer(url: playback))
                .frame(height: 240)
                .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous))
        } else {
            AsyncImage(url: url) { image in
                image.resizable().scaledToFill()
            } placeholder: {
                ZStack {
                    SwoloPalette.inkRaised
                    ProgressView().tint(SwoloPalette.accent)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: 340)
            .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous)
                    .stroke(SwoloPalette.hairline, lineWidth: 1)
            )
        }
    }
}

// MARK: - Comments

@MainActor
private struct CommentsSheet: View {
    @ObservedObject var store: FeedStore
    let post: SocialPost
    @Environment(\.dismiss) private var dismiss
    @State private var draft = ""
    @State private var replyTo: PostComment?

    var body: some View {
        NavigationStack {
            List(store.comments) { comment in
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(comment.author?.displayName ?? "Member")
                            .font(SwoloType.headline)
                            .foregroundStyle(SwoloPalette.textPrimary)
                        Spacer()
                        Text(comment.createdAt, style: .relative)
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textTertiary)
                    }
                    Text(comment.body)
                        .font(SwoloType.body)
                        .foregroundStyle(SwoloPalette.textPrimary)
                    HStack {
                        Button("Reply") { replyTo = comment }
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.accent)
                        if comment.author?.userId == store.viewerId {
                            Button("Delete", role: .destructive) {
                                Task { await store.deleteComment(comment) }
                            }
                            .font(SwoloType.caption)
                        }
                    }
                }
                .listRowBackground(SwoloPalette.inkElevated)
            }
            .listStyle(.plain)
            .swoloPlainSurface()
            .overlay {
                if store.comments.isEmpty {
                    SwoloEmptyState(
                        "No comments",
                        message: "Start the conversation with the first reply.",
                        systemImage: "bubble.right"
                    )
                }
            }
            .safeAreaInset(edge: .bottom) {
                VStack(spacing: 6) {
                    if let replyTo {
                        HStack {
                            Text("Replying to \(replyTo.author?.displayName ?? "comment")")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textTertiary)
                            Spacer()
                            Button("Cancel") { self.replyTo = nil }
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textSecondary)
                        }
                    }
                    HStack(spacing: 8) {
                        TextField("Add a comment", text: $draft)
                            .textFieldStyle(SwoloFieldStyle())
                        Button("Send") {
                            let parent = replyTo?.id
                            let text = draft
                            draft = ""
                            replyTo = nil
                            Task { await store.addComment(post, body: text, parentId: parent) }
                        }
                        .font(SwoloType.label)
                        .foregroundStyle(SwoloPalette.textInverse)
                        .padding(.horizontal, 16)
                        .frame(height: 44)
                        .background(SwoloPalette.paper)
                        .clipShape(
                            RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous)
                        )
                        .disabled(draft.trimmingCharacters(in: .whitespaces).isEmpty)
                        .opacity(draft.trimmingCharacters(in: .whitespaces).isEmpty ? 0.4 : 1)
                    }
                }
                .padding(SwoloMetrics.screenPadding)
                .background(SwoloPalette.ink)
            }
            .navigationTitle("Comments")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                Button("Done") { dismiss() }
            }
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .task { await store.loadComments(post) }
        }
        .preferredColorScheme(.dark)
    }
}

// MARK: - Share

@MainActor
private struct ShareSheet: View {
    @ObservedObject var store: FeedStore
    let post: SocialPost
    @Environment(\.dismiss) private var dismiss
    @State private var conversation = ""

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    SwoloHeader("Share post", eyebrow: "Send to a conversation")
                    SwoloCard {
                        TextField("Conversation ID", text: $conversation)
                            .textInputAutocapitalization(.never)
                            .textFieldStyle(SwoloFieldStyle())
                        SwoloNotice(
                            "Only members of that conversation can open the shared post. The post itself is always checked again against its audience."
                        )
                    }
                }
                .padding(SwoloMetrics.screenPadding)
            }
            .swoloCanvas()
            .navigationTitle("Share post")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Share") {
                        guard let id = UUID(uuidString: conversation) else { return }
                        Task {
                            await store.share(post, to: id)
                            dismiss()
                        }
                    }
                    .disabled(UUID(uuidString: conversation) == nil)
                }
            }
        }
        .preferredColorScheme(.dark)
    }
}
