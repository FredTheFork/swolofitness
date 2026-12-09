/// Stable values for the WebSocket handshake shared with Android and the
/// backend gateway. Event payloads are generated from
/// `contracts/websocket/events.schema.json`.
public enum RealtimeProtocol {
    public static let path = "/v1/socket"
    public static let envelopeVersion = 1
}
