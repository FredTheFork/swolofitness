package com.swolo.feature.moments

import com.swolo.core.network.ApiTransport
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object MomentBindings {
    @Provides
    @Singleton
    fun repository(transport: ApiTransport): MomentRepository = MomentRepository(transport)
}
