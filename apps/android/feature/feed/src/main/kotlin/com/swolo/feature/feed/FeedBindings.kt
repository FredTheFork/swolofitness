package com.swolo.feature.feed

import com.swolo.core.network.ApiTransport
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object FeedBindings {
    @Provides
    @Singleton
    fun repository(transport: ApiTransport): FeedRepository = FeedRepository(transport)
}
