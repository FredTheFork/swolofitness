import Foundation
import SwoloSession

@MainActor
public final class FeedStore: ObservableObject {
    @Published public private(set) var posts: [SocialPost] = []
    @Published public private(set) var comments: [PostComment] = []
    @Published public private(set) var loading = false
    @Published public private(set) var publishing = false
    @Published public private(set) var uploadProgress = ""
    @Published public var scope = "home"
    @Published public var error: String?
    @Published public var notice: String?
    @Published public var visibility = "public"

    private let api: FeedAPI
    public let viewerId: UUID
    private var hasMore = false
    private var cursor: String?

    public init(baseURL: URL, session: SessionManager, clientVersion: String, viewerId: UUID) {
        self.viewerId = viewerId
        self.api = FeedAPI(
            baseURL: baseURL,
            clientVersion: clientVersion,
            token: { try await session.accessToken() }
        )
    }

    public func openScope(_ path: String) async {
        scope = path
        await load()
    }

    public func load(reset: Bool = true) async {
        loading = true
        error = nil
        defer { loading = false }
        if reset {
            cursor = nil
            posts = []
        }
        do {
            let page = try await api.feed(scope, cursor: cursor)
            posts = reset ? page.data : posts + page.data
            cursor = page.page.nextCursor
            hasMore = page.page.hasMore
        } catch {
            self.error = friendly(error)
        }
    }

    public func loadMore() async {
        guard hasMore, !loading else { return }
        do {
            let page = try await api.feed(scope, cursor: cursor)
            posts += page.data
            cursor = page.page.nextCursor
            hasMore = page.page.hasMore
        } catch {
            self.error = friendly(error)
        }
    }

    public func publish(
        body: String,
        media: [(Data, String)],
        venueId: UUID? = nil,
        clubId: UUID? = nil,
        crewId: UUID? = nil,
        eventId: UUID? = nil,
        activityNodeId: UUID? = nil,
        hashtags: [String] = [],
        mentionUserIds: [UUID] = []
    ) async -> Bool {
        let text = body.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty || !media.isEmpty else { return false }
        publishing = true
        error = nil
        defer {
            publishing = false
            uploadProgress = ""
        }
        do {
            var mediaIds: [UUID] = []
            for (index, item) in media.enumerated() {
                uploadProgress = "Uploading \(index + 1) of \(media.count)…"
                mediaIds.append(try await api.upload(data: item.0, contentType: item.1))
            }
            let post = try await api.createPost(
                body: text,
                visibility: visibility,
                mediaIds: mediaIds,
                venueId: venueId,
                clubId: clubId,
                crewId: crewId,
                eventId: eventId,
                activityNodeId: activityNodeId,
                hashtags: hashtags,
                mentionUserIds: mentionUserIds
            )
            posts.insert(post, at: 0)
            notice = "Posted."
            return true
        } catch {
            self.error = friendly(error)
            return false
        }
    }

    public func react(_ post: SocialPost) async {
        do {
            if post.viewerReacted {
                try await api.unreact(post.id)
            } else {
                try await api.react(post.id)
            }
            await load(reset: true)
        } catch {
            self.error = friendly(error)
        }
    }

    public func save(_ post: SocialPost) async {
        do {
            try await api.save(post.id, saved: !post.viewerSaved)
            if let index = posts.firstIndex(where: { $0.id == post.id }) {
                posts[index] = SocialPost(
                    id: post.id, author: post.author, body: post.body, visibility: post.visibility,
                    media: post.media, clubId: post.clubId, crewId: post.crewId,
                    eventId: post.eventId, venueId: post.venueId,
                    activityNodeId: post.activityNodeId, hashtags: post.hashtags,
                    reactionCounts: post.reactionCounts, commentCount: post.commentCount,
                    sharedCount: post.sharedCount, viewerReacted: post.viewerReacted,
                    viewerSaved: !post.viewerSaved, createdAt: post.createdAt,
                    editedAt: post.editedAt
                )
            }
        } catch {
            self.error = friendly(error)
        }
    }

    public func delete(_ post: SocialPost) async {
        do {
            try await api.deletePost(post.id)
            posts.removeAll { $0.id == post.id }
            notice = "Post removed."
        } catch {
            self.error = friendly(error)
        }
    }

    public func hide(_ post: SocialPost) async {
        do {
            try await api.hidePost(post.id)
            posts.removeAll { $0.id == post.id }
        } catch {
            self.error = friendly(error)
        }
    }

    public func mute(author: FeedAuthor) async {
        do {
            try await api.mute(userId: author.userId)
            posts.removeAll { $0.author?.userId == author.userId }
            notice = "Muted \(author.displayName)."
        } catch {
            self.error = friendly(error)
        }
    }

    public func block(author: FeedAuthor) async {
        do {
            try await api.block(userId: author.userId)
            posts.removeAll { $0.author?.userId == author.userId }
            notice = "Blocked \(author.displayName)."
        } catch {
            self.error = friendly(error)
        }
    }

    public func report(_ post: SocialPost) async {
        do {
            try await api.report(targetType: "post", targetId: post.id, reason: "inappropriate")
            notice = "Report submitted for review."
        } catch {
            self.error = friendly(error)
        }
    }

    public func loadComments(_ post: SocialPost) async {
        do {
            comments = try await api.comments(post.id)
        } catch {
            self.error = friendly(error)
        }
    }

    public func addComment(_ post: SocialPost, body: String, parentId: UUID? = nil) async {
        let text = body.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        do {
            let comment = try await api.comment(post.id, body: text, parentId: parentId)
            comments.append(comment)
            if let index = posts.firstIndex(where: { $0.id == post.id }) {
                let current = posts[index]
                posts[index] = SocialPost(
                    id: current.id, author: current.author, body: current.body,
                    visibility: current.visibility, media: current.media,
                    clubId: current.clubId, crewId: current.crewId, eventId: current.eventId,
                    venueId: current.venueId, activityNodeId: current.activityNodeId,
                    hashtags: current.hashtags, reactionCounts: current.reactionCounts,
                    commentCount: current.commentCount + 1, sharedCount: current.sharedCount,
                    viewerReacted: current.viewerReacted, viewerSaved: current.viewerSaved,
                    createdAt: current.createdAt, editedAt: current.editedAt
                )
            }
        } catch {
            self.error = friendly(error)
        }
    }

    public func deleteComment(_ comment: PostComment) async {
        do {
            try await api.deleteComment(comment.id)
            comments.removeAll { $0.id == comment.id }
        } catch {
            self.error = friendly(error)
        }
    }

    public func share(_ post: SocialPost, to conversationId: UUID) async {
        do {
            _ = try await api.share(post.id, conversationId: conversationId)
            notice = "Shared to the conversation."
        } catch {
            self.error = friendly(error)
        }
    }

    private func friendly(_ error: Error) -> String {
        if let error = error as? FeedAPIError { return error.localizedDescription }
        return error.localizedDescription
    }
}
