package com.swolo.app

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.lifecycleScope
import com.swolo.feature.auth.SessionManager
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject
import kotlinx.coroutines.launch

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    @Inject
    lateinit var sessionManager: SessionManager

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // The app canvas is always dark. `enableEdgeToEdge()` without a style
        // follows the device theme and draws dark status-bar icons on that dark
        // canvas in light mode, so the clock and battery disappear.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
        )
        setContent {
            SwoloApp()
        }
        handleDeepLink(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDeepLink(intent)
    }

    private fun handleDeepLink(intent: Intent?) {
        val raw = intent?.dataString
            ?: intent?.getStringExtra("deep_link")
            ?: intent?.getStringExtra("gcm.notification.deep_link")
            ?: return
        if (raw.startsWith("swolo://auth", ignoreCase = true)) {
            lifecycleScope.launch {
                runCatching { sessionManager.handleDeepLink(raw) }
            }
        } else {
            DeepLinkBus.emit(raw)
        }
    }
}
