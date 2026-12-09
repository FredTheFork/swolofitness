package com.swolo.feature.auth

import android.content.Context
import com.swolo.core.network.AccessTokenProvider
import com.swolo.core.network.ApiEnvironment
import com.swolo.core.network.ApiTransport
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object AuthBindings {
    @Provides
    @Singleton
    fun sessionStore(@ApplicationContext context: Context): SessionStore =
        EncryptedSessionStore(context)

    @Provides
    @Singleton
    fun sessionApi(environment: AuthEnvironment): SessionApi =
        HttpAuthApi(
            baseUrl = environment.apiBaseUrl,
            clientVersion = environment.appVersion,
            language = environment.locale,
        )

    @Provides
    @Singleton
    fun sessionManager(
        api: SessionApi,
        store: SessionStore,
        environment: AuthEnvironment,
    ): SessionManager = SessionManager(api, store, environment)

    @Provides
    @Singleton
    fun apiEnvironment(environment: AuthEnvironment): ApiEnvironment = ApiEnvironment(
        baseUrl = environment.apiBaseUrl,
        appVersion = environment.appVersion,
        locale = environment.locale,
    )

    @Provides
    @Singleton
    fun accessTokenProvider(manager: SessionManager): AccessTokenProvider =
        object : AccessTokenProvider {
            override suspend fun accessToken(): String = manager.accessToken()
        }

    @Provides
    @Singleton
    fun apiTransport(
        environment: ApiEnvironment,
        tokens: AccessTokenProvider,
    ): ApiTransport = ApiTransport(environment, tokens)
}
