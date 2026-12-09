package com.swolo.feature.events

import com.swolo.core.network.ApiTransport
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object EventBindings {
    @Provides
    @Singleton
    fun repository(transport: ApiTransport): EventsRepository = EventsRepository(transport)
}
