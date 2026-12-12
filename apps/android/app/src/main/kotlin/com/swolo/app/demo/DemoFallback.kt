package com.swolo.app.demo

/**
 * Shared routes and the last resort for TEST MODE. A path that no feature
 * handler owns answers 404, so a screen shows a real error instead of a
 * pretend success.
 */
object DemoFallback {
    fun handle(call: DemoCall): DemoReply {
        // Media is staged locally. Nothing is uploaded and no URL is fetched.
        if (call.method == "POST" && call.path == "/v1/media/uploads") {
            return DemoReply(
                201,
                """{"media_id":"media-demo-1","upload_url":"https://demo.invalid/media-demo-1","headers":{}}""",
            )
        }
        if (call.method == "PUT" || call.method == "POST") {
            if (call.path.startsWith("/media-demo") || call.path == "/v1/media/media-demo-1") {
                return DemoReply(200)
            }
        }
        if (call.method == "POST" && call.path.endsWith("/complete")) {
            return DemoReply(202, """{"id":"media-demo-1","status":"ready"}""")
        }
        return demoProblem(404, "not_found", "This test-mode route is not available.")
    }
}
