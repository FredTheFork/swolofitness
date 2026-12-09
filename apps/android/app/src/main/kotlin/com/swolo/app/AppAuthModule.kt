package com.swolo.app

import android.content.Context
import com.swolo.feature.auth.AuthEnvironment
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object AppAuthModule {
    @Provides
    @Singleton
    fun authEnvironment(@ApplicationContext context: Context): AuthEnvironment {
        val prefs = context.getSharedPreferences("swolo.installation", Context.MODE_PRIVATE)
        val installationId = prefs.getString("id", null)
            ?: UUID.randomUUID().toString().also {
                prefs.edit().putString("id", it).apply()
            }
        return AuthEnvironment(
            apiBaseUrl = BuildConfig.API_BASE_URL,
            appVersion = BuildConfig.VERSION_NAME,
            locale = Locale.getDefault().toLanguageTag().take(16),
            timezone = TimeZone.getDefault().id,
            installationId = installationId,
        )
    }
}
