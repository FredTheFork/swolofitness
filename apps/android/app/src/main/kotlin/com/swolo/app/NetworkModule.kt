package com.swolo.app

import android.content.Context
import com.swolo.app.demo.DemoInterceptor
import com.swolo.app.demo.DemoMode
import com.swolo.app.demo.DemoState
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import java.util.concurrent.TimeUnit
import javax.inject.Singleton
import okhttp3.OkHttpClient

/**
 * One HTTP client for both the auth API and the application transport.
 *
 * TEST MODE: when `DEMO_MODE` is compiled on, every request is answered inside
 * the app by [DemoInterceptor] and no socket opens. With the flag off the client
 * is the ordinary one and all traffic goes to the configured backend.
 */
@Module
@InstallIn(SingletonComponent::class)
object NetworkModule {
    @Provides
    @Singleton
    fun httpClient(@ApplicationContext context: Context): OkHttpClient {
        val builder = OkHttpClient.Builder()
            .callTimeout(30, TimeUnit.SECONDS)
            .connectTimeout(10, TimeUnit.SECONDS)
        if (DemoMode.active) {
            builder.addInterceptor(DemoInterceptor(DemoState(context)))
        }
        return builder.build()
    }
}
