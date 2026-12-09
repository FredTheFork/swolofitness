package com.swolo.feature.safety

import com.swolo.core.network.ApiTransport
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object SafetyBindings {
    @Provides
    @Singleton
    fun repository(transport: ApiTransport): SafetyRepository = SafetyRepository(transport)
}
