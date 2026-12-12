import Foundation

/// Authenticated WebSocket client for messaging. The socket is a latency hint:
/// every event that matters can be recovered from the HTTP message cursor, so a
/// disconnect never becomes a lost message. Reconnect uses a fresh access token
/// and a bounded exponential backoff.
@MainActor
public final class MessageRealtime {
    public var onEvent: ((String, UUID?, UUID?) -> Void)?
    public var onReady: (() -> Void)?

    private let url: URL
    private let token: @Sendable () async throws -> String
    private let deviceId: UUID
    private var socket: URLSessionWebSocketTask?
    private var receiveTask: Task<Void, Never>?
    private var reconnectTask: Task<Void, Never>?
    private var attempts = 0
    private var stopped = true

    public init(url: URL, deviceId: UUID, token: @escaping @Sendable () async throws -> String) {
        self.url = url
        self.deviceId = deviceId
        self.token = token
    }

    public func connect() {
        stopped = false
        reconnectTask?.cancel()
        reconnectTask = nil
        open()
    }

    public func disconnect() {
        stopped = true
        reconnectTask?.cancel()
        reconnectTask = nil
        receiveTask?.cancel()
        receiveTask = nil
        socket?.cancel(with: .goingAway, reason: nil)
        socket = nil
    }

    private func open() {
        guard !stopped else { return }
        Task { @MainActor in
            do {
                var request = URLRequest(url: url)
                request.setValue("Bearer \(try await token())", forHTTPHeaderField: "Authorization")
                let task = URLSession.shared.webSocketTask(with: request)
                socket = task
                task.resume()
                try await task.send(.string(hello()))
                try await task.send(.string(subscribe()))
                attempts = 0
                receiveLoop(task)
            } catch {
                scheduleReconnect()
            }
        }
    }

    private func hello() throws -> String {
        let payload: [String: Any] = [
            "id": eventId(),
            "type": "hello",
            "v": 1,
            "ts": ISO8601DateFormatter().string(from: Date()),
            "data": [
                "device_id": deviceId.uuidString.lowercased(),
                "app_version": "0.1.0"
            ]
        ]
        return String(data: try JSONSerialization.data(withJSONObject: payload), encoding: .utf8) ?? "{}"
    }

    private func subscribe() throws -> String {
        let payload: [String: Any] = [
            "id": eventId(),
            "type": "subscribe",
            "v": 1,
            "ts": ISO8601DateFormatter().string(from: Date()),
            "data": ["topic": "all"]
        ]
        return String(data: try JSONSerialization.data(withJSONObject: payload), encoding: .utf8) ?? "{}"
    }

    private func receiveLoop(_ task: URLSessionWebSocketTask) {
        receiveTask?.cancel()
        receiveTask = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                do {
                    let message = try await task.receive()
                    guard let self else { return }
                    switch message {
                    case .string(let text):
                        self.handle(text)
                    case .data(let data):
                        if let text = String(data: data, encoding: .utf8) { self.handle(text) }
                    @unknown default:
                        break
                    }
                } catch {
                    guard let self, !Task.isCancelled else { return }
                    self.scheduleReconnect()
                    return
                }
            }
        }
    }

    private func handle(_ text: String) {
        guard
            let data = text.data(using: .utf8),
            let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
            let type = object["type"] as? String
        else { return }
        let event = object["id"] as? String
        var conversationId: UUID?
        var actorId: UUID?
        if let payload = object["data"] as? [String: Any] {
            if let raw = payload["conversation_id"] as? String {
                conversationId = UUID(uuidString: raw)
            }
            if let raw = payload["user_id"] as? String {
                actorId = UUID(uuidString: raw)
            }
        }
        if conversationId == nil,
           let topic = object["topic"] as? String,
           topic.hasPrefix("conversation:") {
            conversationId = UUID(uuidString: String(topic.dropFirst("conversation:".count)))
        }
        if type == "ready" {
            onReady?()
            return
        }
        // Acknowledgements are complete messages, not deliverable events. Acking
        // them would make the server ack the ack indefinitely.
        if type == "ack" || type == "subscribed" || type == "hello" {
            return
        }
        if let event { acknowledge(event) }
        onEvent?(type, conversationId, actorId)
    }

    private func acknowledge(_ eventId: String) {
        guard let socket else { return }
        let payload: [String: Any] = [
            "id": self.eventId(),
            "type": "ack",
            "v": 1,
            "ts": ISO8601DateFormatter().string(from: Date()),
            "data": ["event_id": eventId]
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let text = String(data: data, encoding: .utf8) else { return }
        socket.send(.string(text)) { _ in }
    }

    private func scheduleReconnect() {
        receiveTask?.cancel()
        receiveTask = nil
        socket?.cancel(with: .goingAway, reason: nil)
        socket = nil
        guard !stopped else { return }
        let delay = min(30.0, pow(2.0, Double(attempts)))
        attempts += 1
        reconnectTask?.cancel()
        reconnectTask = Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(delay))
            guard !Task.isCancelled else { return }
            self?.open()
        }
    }

    /// Tells the server that this member is typing in a conversation. The
    /// server expires the signal after six seconds, so a dropped socket or a
    /// lost stop event cannot leave a permanent indicator.
    public func sendTyping(conversationId: UUID, typing: Bool) {
        guard let socket else { return }
        let payload: [String: Any] = [
            "id": eventId(),
            "type": typing ? "typing.start" : "typing.stop",
            "v": 1,
            "ts": ISO8601DateFormatter().string(from: Date()),
            "data": ["conversation_id": conversationId.uuidString.lowercased()]
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let text = String(data: data, encoding: .utf8) else { return }
        socket.send(.string(text)) { _ in }
    }

    private func eventId() -> String {
        let alphabet = Array("0123456789ABCDEFGHJKMNPQRSTVWXYZ")
        let suffix = String((0..<26).map { _ in alphabet.randomElement() ?? "0" })
        return "evt_" + suffix
    }
}
