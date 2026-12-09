package com.swolo.app

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.swolo.core.network.ApiTransport
import com.swolo.feature.auth.AuthEnvironment
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlin.coroutines.resume
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString

object DeepLinkBus {
    private val _links = kotlinx.coroutines.flow.MutableSharedFlow<String>(extraBufferCapacity = 4)
    val links: kotlinx.coroutines.flow.SharedFlow<String> = _links

    fun emit(link: String) {
        _links.tryEmit(link)
    }
}

object PushSupport {
    private const val PREFS = "swolo.push"
    private const val TOKEN_KEY = "token"

    fun isConfigured(): Boolean =
        BuildConfig.FIREBASE_APPLICATION_ID.isNotBlank() &&
            BuildConfig.FIREBASE_API_KEY.isNotBlank() &&
            BuildConfig.FIREBASE_PROJECT_ID.isNotBlank() &&
            BuildConfig.FIREBASE_SENDER_ID.isNotBlank()

    fun initialize(context: Context): FirebaseApp? {
        if (!isConfigured()) return null
        FirebaseApp.getApps(context).firstOrNull()?.let { return it }
        val options = FirebaseOptions.Builder()
            .setApplicationId(BuildConfig.FIREBASE_APPLICATION_ID)
            .setApiKey(BuildConfig.FIREBASE_API_KEY)
            .setProjectId(BuildConfig.FIREBASE_PROJECT_ID)
            .setGcmSenderId(BuildConfig.FIREBASE_SENDER_ID)
            .apply {
                if (BuildConfig.FIREBASE_STORAGE_BUCKET.isNotBlank()) {
                    setStorageBucket(BuildConfig.FIREBASE_STORAGE_BUCKET)
                }
            }
            .build()
        return FirebaseApp.initializeApp(context, options)
    }

    fun storeToken(context: Context, token: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(TOKEN_KEY, token)
            .apply()
    }

    fun storedToken(context: Context): String? =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(TOKEN_KEY, null)

    suspend fun currentToken(context: Context): String? {
        initialize(context) ?: return null
        return withContext(Dispatchers.IO) {
            suspendCancellableCoroutine { continuation ->
                FirebaseMessaging.getInstance().token
                    .addOnCompleteListener { task ->
                        if (task.isSuccessful) {
                            val token = task.result
                            storeToken(context, token)
                            continuation.resume(token)
                        } else {
                            continuation.resume(null)
                        }
                    }
            }
        }
    }
}

class SwoloMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        PushSupport.storeToken(applicationContext, token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        if (
            Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            return
        }
        val channelId = "swolo_activity"
        if (Build.VERSION.SDK_INT >= 26) {
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(
                NotificationChannel(
                    channelId,
                    "SWOLO activity",
                    NotificationManager.IMPORTANCE_DEFAULT,
                ).apply {
                    description = "Messages, communities, events, bookings and safety updates"
                },
            )
        }
        val link = message.data["deep_link"] ?: "swolo://notifications"
        val intent = Intent(this, MainActivity::class.java).apply {
            action = "com.swolo.app.OPEN_NOTIFICATION"
            putExtra("deep_link", link)
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pending = PendingIntent.getActivity(
            this,
            link.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val title = message.notification?.title ?: "SWOLO"
        val body = message.notification?.body
            ?: message.data["preview"]
            ?: "New activity"
        val builder = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(applicationInfo.icon)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setContentIntent(pending)
        NotificationManagerCompat.from(this).notify(link.hashCode(), builder.build())
    }
}

@Serializable
private data class AndroidDeviceRegistration(
    @SerialName("installation_id") val installationId: String,
    val platform: String = "android",
    @SerialName("app_version") val appVersion: String,
    val locale: String,
    val timezone: String,
    @SerialName("push_token") val pushToken: String,
)

@HiltViewModel
class PushRegistrarViewModel @Inject constructor(
    private val transport: ApiTransport,
    private val environment: AuthEnvironment,
) : ViewModel() {
    private var registered: String? = null

    fun register(context: Context) {
        if (!PushSupport.isConfigured()) return
        viewModelScope.launch {
            val token = PushSupport.currentToken(context.applicationContext) ?: return@launch
            if (token == registered) return@launch
            val body = AndroidDeviceRegistration(
                installationId = environment.installationId,
                appVersion = environment.appVersion,
                locale = environment.locale,
                timezone = environment.timezone,
                pushToken = token,
            )
            runCatching {
                transport.post(
                    "v1/devices",
                    transport.json.encodeToString(body),
                    expected = 200,
                )
            }.onSuccess { registered = token }
        }
    }
}
