package com.swolo.app.demo

import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer

/**
 * TEMPORARY: answers every HTTP call in the process from [DemoRouter], so TEST
 * MODE never opens a socket. It is installed only when `DEMO_MODE` is true.
 */
class DemoInterceptor(private val state: DemoState) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        val url = request.url
        val body = request.body?.let { requestBody ->
            val buffer = Buffer()
            requestBody.writeTo(buffer)
            buffer.readUtf8()
        }
        val call = DemoCall(
            method = request.method,
            path = url.encodedPath,
            query = url.queryParameterNames.associateWith { url.queryParameter(it).orEmpty() },
            body = body,
        )
        val reply = DemoRouter.handle(call, state)
        return Response.Builder()
            .request(request)
            .protocol(Protocol.HTTP_1_1)
            .code(reply.status)
            .message("Demo")
            .header("Content-Type", "application/json")
            .body(reply.body.toResponseBody(JSON_MEDIA))
            .build()
    }

    private companion object {
        val JSON_MEDIA = "application/json".toMediaType()
    }
}
