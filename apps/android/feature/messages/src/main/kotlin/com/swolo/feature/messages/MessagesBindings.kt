package com.swolo.feature.messages

import android.content.Context
import com.swolo.core.network.AccessTokenProvider
import com.swolo.core.network.ApiTransport
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object MessagesBindings {
    @Provides
    @Singleton
    fun repository(
        transport: ApiTransport,
        tokens: AccessTokenProvider,
        @dagger.hilt.android.qualifiers.ApplicationContext context: Context,
    ): MessagesRepository = MessagesRepository(transport, tokens, context)
}
