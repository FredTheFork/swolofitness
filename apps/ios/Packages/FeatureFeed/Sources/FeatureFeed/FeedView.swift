import PhotosUI
import AVKit
import SwoloSession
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
            VStack(spacing: 0) {
                Picker("Feed", selection: $store.scope) {
                    Text("Home").tag("home")
                    Text("Following").tag("following")
                }
                .pickerStyle(.segmented)
                .padding(.horizontal)
                .onChange(of: store.scope) { Task { await store.load() } }
                if !["home", "following"].contains(store.scope) {
                    Text("Topic feed: \(store.scope)")
                        .font(.caption).foregroundStyle(.secondary)
                }
                ScrollView {
                    LazyVStack(spacing: 16) {
                        if let error = store.error {
                            Text(error).foregroundStyle(.red).padding()
                        }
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
                    .padding()
                }
                .refreshable { await store.load() }
            }
            .navigationTitle("Feed")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Button("Home") { Task { await store.openScope("home") } }
                        Button("Following") { Task { await store.openScope("following") } }
                        Button("Club feed") { topicKind = "clubs"; showTopics = true }
                        Button("Crew feed") { topicKind = "crews"; showTopics = true }
                        Button("Venue feed") { topicKind = "venues"; showTopics = true }
                        Button("Profile feed") { topicKind = "users"; showTopics = true }
                        Button("Event posts") { topicKind = "events"; showTopics = true }
                    } label: {
                        Label("Feeds", systemImage: "line.3.horizontal")
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        isComposerPresented = true
                    } label: {
                        Label("New post", systemImage: "square.and.pencil")
                    }
                }
            }
            .sheet(isPresented: $showTopics) {
                NavigationStack {
                    Form {
                        Section("Topic feed") {
                            TextField("\(topicKind.capitalized) ID", text: $topicId)
                                .textInputAutocapitalization(.never)
                            Text("The backend checks membership or audience before returning any post or media.")
                                .font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                    .navigationTitle("Open feed")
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
            }
            .task { await store.load() }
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
                        .font(.footnote)
                        .padding(10)
                        .background(.thinMaterial, in: Capsule())
                        .padding()
                        .onTapGesture { store.notice = nil }
                }
            }
        }
    }

    private var composer: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("What did you train today?", text: $composerText, axis: .vertical)
                        .lineLimit(3...8)
                }
                Section("Visibility") {
                    Picker("Who can see this", selection: $store.visibility) {
                        Text("Everyone").tag("public")
                        Text("Followers").tag("followers")
                        Text("Connections").tag("connections")
                        Text("Club only").tag("club")
                        Text("Crew only").tag("crew")
                        Text("Event only").tag("event")
                    }
                }
                Section("Photos") {
                    PhotosPicker(
                        selection: $selection,
                        maxSelectionCount: 4,
                        matching: .any(of: [.images, .videos])
                    ) {
                        Label("Add up to four photos or videos", systemImage: "photo.on.rectangle")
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
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
                Section("Tags") {
                    TextField("Venue ID (optional)", text: $venueText)
                        .textInputAutocapitalization(.never)
                    TextField("Activity ID (optional)", text: $activityText)
                        .textInputAutocapitalization(.never)
                    if store.visibility == "club" {
                        TextField("Club ID (required)", text: $clubText)
                            .textInputAutocapitalization(.never)
                    }
                    if store.visibility == "crew" {
                        TextField("Crew ID (required)", text: $crewText)
                            .textInputAutocapitalization(.never)
                    }
                    if store.visibility == "event" {
                        TextField("Event ID (required)", text: $eventText)
                            .textInputAutocapitalization(.never)
                    }
                    TextField("Hashtags, comma separated", text: $hashtagsText)
                        .textInputAutocapitalization(.never)
                    TextField("Mentioned member IDs, comma separated", text: $mentionsText)
                        .textInputAutocapitalization(.never)
                }
                if !store.uploadProgress.isEmpty {
                    Section { Text(store.uploadProgress) }
                }
                Section {
                    Text("Posts are checked by the baseline moderation filter before publication. Media is only published after processing and approval.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }
            .navigationTitle("New post")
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
    }
}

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
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                AsyncImage(url: post.author?.avatarUrl) { image in
                    image.resizable().scaledToFill()
                } placeholder: {
                    Circle().fill(.quaternary)
                }
                .frame(width: 38, height: 38).clipShape(Circle())
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 4) {
                        Text(post.author?.displayName ?? "SWOLO member").font(.headline)
                        if post.author?.verifiedProfessional == true {
                            Image(systemName: "checkmark.seal.fill").foregroundStyle(.blue).font(.caption)
                        }
                    }
                    Text("@\(post.author?.username ?? "member") · \(post.createdAt.formatted(.relative(presentation: .numeric)))")
                        .font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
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
                }
            }
            if !post.body.isEmpty {
                Text(post.body)
            }
            if !post.hashtags.isEmpty {
                Text(post.hashtags.map { "#\($0)" }.joined(separator: " "))
                    .font(.caption).foregroundStyle(.tint)
            }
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
            HStack(spacing: 22) {
                Button(action: onReact) {
                    Label("\(post.reactionTotal)", systemImage: post.viewerReacted ? "heart.fill" : "heart")
                }
                Button(action: onComment) {
                    Label("\(post.commentCount)", systemImage: "bubble.right")
                }
                Button(action: onShare) {
                    Label("\(post.sharedCount)", systemImage: "square.and.arrow.up")
                }
                Spacer()
                Button(action: onSave) {
                    Image(systemName: post.viewerSaved ? "bookmark.fill" : "bookmark")
                }
            }
            .buttonStyle(.borderless)
            .font(.subheadline)
        }
        .padding()
        .background(.background, in: RoundedRectangle(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).stroke(.quaternary))
        .contextMenu {
            if post.author != nil {
                Button("Remove my post", role: .destructive, action: onDelete)
            }
        }
    }

    @ViewBuilder
    private func mediaView(_ media: PostMedia, url: URL) -> some View {
        if media.isVideo, let playback = media.playbackUrl {
            VideoPlayer(player: AVPlayer(url: playback))
                .frame(height: 240)
                .clipShape(RoundedRectangle(cornerRadius: 12))
        } else {
            AsyncImage(url: url) { image in
                image.resizable().scaledToFill()
            } placeholder: {
                ProgressView()
            }
            .frame(maxWidth: .infinity, maxHeight: 340)
            .clipShape(RoundedRectangle(cornerRadius: 12))
        }
    }
}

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
                        Text(comment.author?.displayName ?? "Member").font(.subheadline.bold())
                        Spacer()
                        Text(comment.createdAt, style: .relative).font(.caption2).foregroundStyle(.secondary)
                    }
                    Text(comment.body)
                    HStack {
                        Button("Reply") { replyTo = comment }
                            .font(.caption)
                        if comment.author?.userId == store.viewerId {
                            Button("Delete", role: .destructive) {
                                Task { await store.deleteComment(comment) }
                            }.font(.caption)
                        }
                    }
                }
            }
            .overlay {
                if store.comments.isEmpty {
                    ContentUnavailableView("No comments", systemImage: "bubble.right")
                }
            }
            .safeAreaInset(edge: .bottom) {
                VStack(spacing: 4) {
                    if let replyTo {
                        HStack {
                            Text("Replying to \(replyTo.author?.displayName ?? "comment")")
                                .font(.caption).foregroundStyle(.secondary)
                            Spacer()
                            Button("Cancel") { self.replyTo = nil }
                        }
                    }
                    HStack {
                        TextField("Add a comment", text: $draft)
                            .textFieldStyle(.roundedBorder)
                        Button("Send") {
                            let parent = replyTo?.id
                            let text = draft
                            draft = ""
                            replyTo = nil
                            Task { await store.addComment(post, body: text, parentId: parent) }
                        }
                        .disabled(draft.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                }
                .padding()
                .background(.bar)
            }
            .navigationTitle("Comments")
            .toolbar { Button("Done") { dismiss() } }
            .task { await store.loadComments(post) }
        }
    }
}

@MainActor
private struct ShareSheet: View {
    @ObservedObject var store: FeedStore
    let post: SocialPost
    @Environment(\.dismiss) private var dismiss
    @State private var conversation = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("Share to a conversation") {
                    TextField("Conversation ID", text: $conversation)
                        .textInputAutocapitalization(.never)
                }
                Section {
                    Text("Only members of that conversation can open the shared post. The post itself is always checked again against its audience.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Share post")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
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
    }
}
