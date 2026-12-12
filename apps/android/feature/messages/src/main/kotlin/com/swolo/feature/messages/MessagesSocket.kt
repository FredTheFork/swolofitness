package com.swolo.feature.messages

import java.util.concurrent.TimeUnit
import kotlin.math.min
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject

/**
 * Authenticated messaging socket. It is only a latency hint: every event is
 * recoverable from the HTTP cursor, so reconnects ask the repository for the
 * messages after the highest sequence already held. Reconnect uses a fresh
 * token and bounded backoff, and each received envelope is acknowledged.
 */
class MessagesSocket(
    private val realtimeUrl: String,
    private val repository: MessagesRepository,
    private val scope: CoroutineScope,
    private val onReady: () -> Unit,
    private val onEvent: (String, String?) -> Unit,
) {
    private val client = OkHttpClient.Builder()
        .pingInterval(25, TimeUnit.SECONDS)
        .build()
    private var socket: WebSocket? = null
    private var reconnectJob: Job? = null
    private var attempts = 0
    @Volatile private var stopped = false

    fun connect() {
        stopped = false
        reconnectJob?.cancel()
        scope.launch {
            runCatching {
                val token = repository.token()
                val url = realtimeUrl.trimEnd('/') + "/v1/socket"
                val request = Request.Builder()
                    .url(url)
                    .header("Authorization", "Bearer $token")
                    .build()
                socket = client.newWebSocket(request, listener)
            }.onFailure { scheduleReconnect() }
        }
    }

    /** Best-effort typing hint. The HTTP cursor remains the source of truth. */
    fun sendTyping(conversationId: String, typing: Boolean) {
        val envelope = JSONObject(
            mapOf(
                "id" to eventId(),
                "type" to if (typing) "typing.start" else "typing.stop",
                "v" to 1,
                "ts" to java.time.Instant.now().toString(),
                "data" to mapOf("conversation_id" to conversationId),
            ),
        ).toString()
        socket?.send(envelope)
    }

    fun disconnect() {
        stopped = true
        reconnectJob?.cancel()
        reconnectJob = null
        socket?.close(1000, "leaving messages")
        socket = null
    }

    private val listener = object : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) {
            attempts = 0
            webSocket.send(hello())
            webSocket.send(subscribe())
        }

        override fun onMessage(webSocket: WebSocket, text: String) {
            val envelope = runCatching { JSONObject(text) }.getOrNull() ?: return
            val type = envelope.optString("type")
            if (type == "ready") {
                onReady()
                return
            }
            // Control envelopes are complete; acking an ack would loop forever.
            if (type.isBlank() || type == "subscribed" || type == "ack" || type == "hello") return
            val eventId = envelope.optString("id").takeIf { it.isNotBlank() }
            if (eventId != null) {
                webSocket.send(ack(eventId))
            }
            val data = envelope.optJSONObject("data")
            val conversationId = data?.optString("conversation_id")?.takeIf { it.isNotBlank() }
                ?: envelope.optString("topic")
                    .takeIf { it.startsWith("conversation:") }
                    ?.removePrefix("conversation:")
            onEvent(type, conversationId)
        }

        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
            scheduleReconnect()
        }

        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
            scheduleReconnect()
        }
    }

    private fun scheduleReconnect() {
        if (stopped) return
        socket?.cancel()
        socket = null
        val delaySeconds = min(30.0, Math.pow(2.0, attempts.toDouble())).toLong()
        attempts += 1
        reconnectJob?.cancel()
        reconnectJob = scope.launch {
            delay(delaySeconds.coerceAtLeast(1) * 1_000)
            if (!stopped) connect()
        }
    }

    private fun hello(): String = JSONObject(
        mapOf(
            "id" to eventId(),
            "type" to "hello",
            "v" to 1,
            "ts" to java.time.Instant.now().toString(),
            "data" to mapOf(
                "device_id" to deviceId(),
                "app_version" to "0.1.0",
            ),
        ),
    ).toString()

    private fun subscribe(): String = JSONObject(
        mapOf(
            "id" to eventId(),
            "type" to "subscribe",
            "v" to 1,
            "ts" to java.time.Instant.now().toString(),
            "data" to mapOf("topic" to "all"),
        ),
    ).toString()

    private fun ack(eventId: String): String = JSONObject(
        mapOf(
            "id" to eventId(),
            "type" to "ack",
            "v" to 1,
            "ts" to java.time.Instant.now().toString(),
            "data" to mapOf("event_id" to eventId),
        ),
    ).toString()

    private fun eventId(): String {
        val alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
        return "evt_" + (1..26).map { alphabet.random() }.joinToString("")
    }

    private fun deviceId(): String = repository.installationId()
}
