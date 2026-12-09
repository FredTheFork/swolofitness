import Foundation
import SwoloSession

@MainActor
public final class MomentStore: ObservableObject {
    @Published public private(set) var moments: [Moment] = []
    @Published public private(set) var comments: [MomentComment] = []
    @Published public private(set) var prompt: MomentPrompt?
    @Published public private(set) var loading = false
    @Published public private(set) var publishing = false
    @Published public var error: String?
    @Published public var notice: String?

    private let api: MomentAPI
    private var cursor: String?
    private var hasMore = false

    public init(baseURL: URL, session: SessionManager, clientVersion: String) {
        self.api = MomentAPI(
            baseURL: baseURL,
            clientVersion: clientVersion,
            token: { try await session.accessToken() }
        )
    }

    public func load(clubId: UUID? = nil) async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            async let page = api.list(clubId: clubId)
            async let prompt = api.prompt(clubId: clubId)
            let result = try await page
            moments = result.data
            cursor = result.page.nextCursor
            hasMore = result.page.hasMore
            self.prompt = try await prompt
        } catch {
            self.error = friendly(error)
        }
    }

    public func loadMore() async {
        guard hasMore, !loading else { return }
        do {
            let page = try await api.list(cursor: cursor)
            moments += page.data
            cursor = page.page.nextCursor
            hasMore = page.page.hasMore
        } catch {
            self.error = friendly(error)
        }
    }

    public func publish(
        capture: CapturedMoment,
        visibility: String,
        caption: String,
        clubId: UUID?
    ) async -> Bool {
        guard !capture.media.isEmpty else { return false }
        publishing = true
        error = nil
        defer { publishing = false }
        do {
            let moment = try await api.publish(
                capture: capture,
                visibility: visibility,
                caption: caption,
                promptId: prompt?.id,
                clubId: clubId
            )
            moments.insert(moment, at: 0)
            notice = "Moment published."
            return true
        } catch {
            self.error = friendly(error)
            return false
        }
    }

    public func react(_ moment: Moment) async {
        do {
            try await api.react(moment.id)
            await load()
        } catch {
            self.error = friendly(error)
        }
    }

    public func loadComments(_ moment: Moment) async {
        do { comments = try await api.comments(moment.id) }
        catch { self.error = friendly(error) }
    }

    public func comment(_ moment: Moment, body: String) async {
        let text = body.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        do {
            comments.append(try await api.comment(moment.id, body: text))
        } catch {
            self.error = friendly(error)
        }
    }

    public func deleteComment(_ comment: MomentComment) async {
        do {
            try await api.deleteComment(comment.id)
            comments.removeAll { $0.id == comment.id }
        } catch {
            self.error = friendly(error)
        }
    }

    public func delete(_ moment: Moment) async {
        do {
            try await api.delete(moment.id)
            moments.removeAll { $0.id == moment.id }
        } catch {
            self.error = friendly(error)
        }
    }

    public func report(_ moment: Moment) async {
        do {
            try await api.report(moment.id)
            notice = "Report submitted for review."
        } catch {
            self.error = friendly(error)
        }
    }

    private func friendly(_ error: Error) -> String {
        if let error = error as? MomentAPIError { return error.localizedDescription }
        return error.localizedDescription
    }
}
