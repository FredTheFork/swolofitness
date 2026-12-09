package com.swolo.app

import android.app.Application
import com.swolo.core.common.BuildEnvironment
import com.swolo.core.common.EnvironmentValidator
import dagger.hilt.android.HiltAndroidApp

@HiltAndroidApp
class SwoloApplication : Application() {
    override fun onCreate() {
        super.onCreate()

        val environment = BuildEnvironment.fromBuildType(BuildConfig.BUILD_TYPE)
        EnvironmentValidator.validate(
            environment = environment,
            apiBaseUrl = BuildConfig.API_BASE_URL,
            realtimeUrl = BuildConfig.REALTIME_URL,
        )
        // Firebase is initialised only when the release owner supplies its
        // public client values. Without them the in-app inbox still works.
        PushSupport.initialize(this)
    }
}
