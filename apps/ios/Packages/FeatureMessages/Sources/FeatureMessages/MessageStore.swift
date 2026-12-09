import Foundation
import SwoloSession

@MainActor
public final class MessageStore: ObservableObject {
    @Published public private(set) var conversations: [Conversation] = []
    @Published public private(set) var archivedConversations: [Conversation] = []
    @Published public private(set) var requests: [MessageRequest] = []
    @Published public private(set) var invites: [ConversationInvite] = []
    @Published public private(set) var messages: [Message] = []
    @Published public private(set) var selected: Conversation?
    @Published public private(set) var hasMore = false
    @Published public private(set) var loading = false
    @Published public private(set) var sending = false
    @Published public var error: String?
    @Published public var notice: String?

    private let api: MessageAPI
    private let realtimeURL: URL
    private let deviceId: UUID
    private var realtime: MessageRealtime?
    private var loadingOlder = false

    public init(
        baseURL: URL,
        realtimeURL: URL,
        session: SessionManager,
        clientVersion: String,
        deviceId: UUID
    ) {
        self.api = MessageAPI(
            baseURL: baseURL,
            clientVersion: clientVersion,
            token: { try await session.accessToken() }
        )
        self.realtimeURL = realtimeURL
        self.deviceId = deviceId
    }

    deinit {
        // URLSessionWebSocketTask owns its own lifecycle; the task is cancelled
        // when the signed-in shell disappears through stopRealtime().
    }

    public var unreadTotal: Int {
        conversations.reduce(0) { $0 + $1.unreadCount }
    }

    public func load() async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            async let active = api.conversations(archived: false)
            async let archived = api.conversations(archived: true)
            async let pending = api.requests()
            async let invited = api.invites()
            conversations = try await active.data
            archivedConversations = try await archived.data
            requests = try await pending
            invites = try await invited
            if selected == nil { startRealtime() }
        } catch {
            self.error = friendly(error)
        }
    }

    public func open(_ conversation: Conversation) async {
        selected = conversation
        messages = []
        hasMore = false
        await loadMessages()
        startRealtime()
    }

    public func closeConversation() {
        selected = nil
        messages = []
    }

    public func loadMessages() async {
        guard let conversation = selected else { return }
        do {
            let page = try await api.messages(conversation.id, limit: 50)
            merge(page.data)
            hasMore = page.page.hasMore
            if let last = messages.last, last.seq > conversation.lastReadSeq {
                try? await api.markRead(conversation.id, seq: last.seq)
                await refreshConversation(conversation.id)
            }
        } catch {
            self.error = friendly(error)
        }
    }

    public func loadOlder() async {
        guard !loadingOlder, hasMore, let first = messages.first, let conversation = selected else { return }
        loadingOlder = true
        defer { loadingOlder = false }
        do {
            let page = try await api.messages(conversation.id, beforeSeq: first.seq, limit: 50)
            merge(page.data)
            hasMore = page.page.hasMore
        } catch {
            self.error = friendly(error)
        }
    }

    public func send(text: String, replyToId: UUID? = nil) async {
        guard let conversation = selected, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        sending = true
        error = nil
        defer { sending = false }
        do {
            let message = try await api.sendText(
                conversation.id,
                text: text.trimmingCharacters(in: .whitespacesAndNewlines),
                replyToId: replyToId
            )
            merge([message])
            await refreshConversation(conversation.id)
        } catch {
            self.error = friendly(error)
        }
    }

    public func send(data: Data, contentType: String) async {
        guard let conversation = selected else { return }
        sending = true
        error = nil
        defer { sending = false }
        do {
            let message = try await api.sendMedia(conversation.id, data: data, contentType: contentType)
            merge([message])
            await refreshConversation(conversation.id)
        } catch {
            self.error = friendly(error)
        }
    }

    public func delete(_ message: Message) async {
        do {
            try await api.delete(messageId: message.id)
            messages.removeAll { $0.id == message.id }
            notice = "Message deleted."
        } catch {
            self.error = friendly(error)
        }
    }

    public func edit(_ message: Message, body: String) async {
        do {
            let updated = try await api.edit(messageId: message.id, body: body)
            merge([updated])
        } catch {
            self.error = friendly(error)
        }
    }

    public func react(_ message: Message, reaction: String = "like") async {
        do {
            try await api.react(messageId: message.id, reaction: reaction, active: true)
            notice = "Reaction sent."
            await loadMessages()
        } catch {
            self.error = friendly(error)
        }
    }

    public func accept(_ request: MessageRequest) async {
        do {
            try await api.acceptRequest(request.id)
            requests.removeAll { $0.id == request.id }
            await load()
        } catch {
            self.error = friendly(error)
        }
    }

    public func decline(_ request: MessageRequest) async {
        do {
            try await api.declineRequest(request.id)
            requests.removeAll { $0.id == request.id }
        } catch {
            self.error = friendly(error)
        }
    }

    public func accept(_ invite: ConversationInvite) async {
        do {
            let conversation = try await api.acceptInvite(invite.id)
            invites.removeAll { $0.id == invite.id }
            await load()
            await open(conversation)
        } catch {
            self.error = friendly(error)
        }
    }

    public func decline(_ invite: ConversationInvite) async {
        do {
            try await api.declineInvite(invite.id)
            invites.removeAll { $0.id == invite.id }
        } catch {
            self.error = friendly(error)
        }
    }

    public func startDirect(with memberId: UUID) async {
        do {
            let conversation = try await api.createDirect(memberId: memberId)
            await load()
            await open(conversation)
        } catch {
            self.error = friendly(error)
        }
    }

    public func createGroup(subject: String, memberIds: [UUID]) async {
        do {
            let conversation = try await api.createGroup(subject: subject, memberIds: memberIds)
            await load()
            await open(conversation)
        } catch {
            self.error = friendly(error)
        }
    }

    public func invite(_ userId: UUID) async {
        guard let conversation = selected else { return }
        do {
            try await api.invite(conversation.id, userId: userId)
            notice = "Invitation sent."
        } catch {
            self.error = friendly(error)
        }
    }

    public func addMember(_ userId: UUID) async {
        guard let conversation = selected else { return }
        do {
            try await api.addMember(conversation.id, userId: userId)
            notice = "Member added."
            await refreshConversation(conversation.id)
        } catch {
            self.error = friendly(error)
        }
    }

    public func setRole(_ userId: UUID, role: String) async {
        guard let conversation = selected else { return }
        do {
            try await api.setRole(conversation.id, userId: userId, role: role)
            notice = "Member role updated."
            await refreshConversation(conversation.id)
        } catch {
            self.error = friendly(error)
        }
    }

    public func removeMember(_ userId: UUID) async {
        guard let conversation = selected else { return }
        do {
            try await api.removeMember(conversation.id, userId: userId)
            notice = "Member removed."
            await refreshConversation(conversation.id)
        } catch {
            self.error = friendly(error)
        }
    }

    public func renameGroup(_ subject: String) async {
        guard let conversation = selected else { return }
        do {
            let updated = try await api.updateGroup(conversation.id, subject: subject)
            selected = updated
            if let index = conversations.firstIndex(where: { $0.id == updated.id }) {
                conversations[index] = updated
            }
            notice = "Group information updated."
        } catch {
            self.error = friendly(error)
        }
    }

    public func archive(_ conversation: Conversation, archived: Bool) async {
        do {
            try await api.archive(conversation.id, archived: archived)
            await load()
            if selected?.id == conversation.id { closeConversation() }
        } catch {
            self.error = friendly(error)
        }
    }

    public func mute(_ conversation: Conversation, muted: Bool) async {
        do {
            try await api.mute(conversation.id, muted: muted)
            await refreshConversation(conversation.id)
        } catch {
            self.error = friendly(error)
        }
    }

    public func leave(_ conversation: Conversation) async {
        do {
            try await api.leave(conversation.id)
            closeConversation()
            await load()
        } catch {
            self.error = friendly(error)
        }
    }

    public func block(_ userId: UUID) async {
        do {
            try await api.block(userId: userId)
            notice = "Member blocked."
            await load()
        } catch {
            self.error = friendly(error)
        }
    }

    public func report(_ message: Message, reason: String) async {
        do {
            try await api.report(targetType: "message", targetId: message.id, reason: reason)
            notice = "Report submitted for review."
        } catch {
            self.error = friendly(error)
        }
    }

    public func startRealtime() {
        guard realtime == nil else { return }
        let client = MessageRealtime(
            url: realtimeURL.appendingPathComponent("v1/socket"),
            deviceId: deviceId,
            token: { [api] in try await api.realtimeToken() }
        )
        client.onReady = { [weak self] in
            Task { await self?.resync() }
        }
        client.onEvent = { [weak self] type, conversationId in
            guard let self else { return }
            if type == "message.created" || type == "message.updated" || type == "message.deleted" {
                if let conversationId, conversationId == self.selected?.id {
                    Task { await self.refreshLatest() }
                }
                Task { await self.load() }
            } else if type == "message.reaction" {
                if let conversationId, conversationId == self.selected?.id {
                    Task { await self.loadMessages() }
                }
            } else if type == "conversation.created" || type == "conversation.invite" || type == "conversation.left" {
                Task { await self.load() }
            } else if type == "message.request" {
                Task { await self.load() }
            }
        }
        realtime = client
        client.connect()
    }

    private func resync() async {
        await load()
        await refreshLatest()
    }

    public func stopRealtime() {
        realtime?.disconnect()
        realtime = nil
    }

    private func refreshLatest() async {
        guard let conversation = selected else { return }
        do {
            let page = try await api.messages(conversation.id, afterSeq: messages.last?.seq, limit: 50)
            merge(page.data)
            if let newest = page.data.last {
                try? await api.markRead(conversation.id, seq: newest.seq)
            }
        } catch {
            self.error = friendly(error)
        }
    }

    private func refreshConversation(_ id: UUID) async {
        if let updated = try? await api.conversation(id) {
            if let index = conversations.firstIndex(where: { $0.id == id }) {
                conversations[index] = updated
            }
            if selected?.id == id { selected = updated }
        }
    }

    private func merge(_ incoming: [Message]) {
        var byId = Dictionary(uniqueKeysWithValues: messages.map { ($0.id, $0) })
        for message in incoming {
            byId[message.id] = message
        }
        messages = byId.values.sorted { $0.seq < $1.seq }
    }

    private func friendly(_ error: Error) -> String {
        if let error = error as? MessageAPIError { return error.localizedDescription }
        return error.localizedDescription
    }
}

