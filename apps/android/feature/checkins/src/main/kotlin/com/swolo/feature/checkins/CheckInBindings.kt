package com.swolo.feature.checkins

import com.swolo.core.network.ApiTransport
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object CheckInBindings {
    @Provides
    @Singleton
    fun repository(transport: ApiTransport): CheckInRepository = CheckInRepository(transport)
}
