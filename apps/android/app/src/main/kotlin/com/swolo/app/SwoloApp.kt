package com.swolo.app

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.ScrollableTabRow
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import com.swolo.core.ui.theme.SwoloTheme
import com.swolo.feature.auth.AuthScreen
import com.swolo.feature.auth.SessionState
import com.swolo.feature.auth.SessionViewModel
import com.swolo.feature.checkins.CheckInScreen
import com.swolo.feature.communities.CommunitiesScreen
import com.swolo.feature.discover.DiscoverScreen
import com.swolo.feature.events.EventsScreen
import com.swolo.feature.feed.FeedScreen
import com.swolo.feature.messages.MessagesScreen
import com.swolo.feature.moments.MomentsScreen
import com.swolo.feature.onboarding.OnboardingScreen
import com.swolo.feature.profile.ProfileScreen
import com.swolo.feature.safety.SafetyScreen
import com.swolo.feature.settings.NotificationsScreen
import com.swolo.feature.settings.SettingsScreen
import com.swolo.feature.trainers.TrainersScreen
import com.swolo.feature.venues.VenuesScreen

@Composable
fun SwoloApp(viewModel: SessionViewModel = hiltViewModel()) {
    val session by viewModel.state.collectAsState()
    SwoloTheme {
        when (val current = session) {
            SessionState.Launching -> Splash()
            SessionState.Unauthenticated -> AuthScreen(viewModel)
            is SessionState.Authenticated -> SignedIn(
                userId = current.userId,
                onSignedOut = viewModel::logout,
            )
        }
    }
}

@Composable
private fun SignedIn(
    userId: String,
    onSignedOut: () -> Unit,
    viewModel: AppViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsState()
    LaunchedEffect(userId) { viewModel.load() }

    when {
        ui.loading -> Splash()
        ui.error != null -> Box(
            modifier = Modifier.fillMaxSize(),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(ui.error.orEmpty())
                Button(onClick = { viewModel.load() }) { Text("Try again") }
            }
        }
        !ui.emailVerified -> VerificationScreen(
            busy = ui.verificationBusy,
            notice = ui.verificationNotice,
            onResend = viewModel::resendVerification,
            onCheck = viewModel::load,
            onSignOut = onSignedOut,
        )
        !ui.onboardingComplete -> OnboardingScreen(onComplete = { viewModel.load() })
        else -> AccountShell(onSignedOut = onSignedOut)
    }
}

private fun tabForLink(link: String): Int = when (android.net.Uri.parse(link).host.orEmpty()) {
    "conversation", "message", "messages" -> 7
    "club", "crew", "community" -> 3
    "event", "rsvp" -> 4
    "trainer", "booking", "professional" -> 5
    "venue" -> 1
    "post", "moment", "hashtag" -> 6
    "safety", "appeal", "privacy" -> 10
    "notifications" -> 11
    else -> 2
}

@Composable
private fun AccountShell(onSignedOut: () -> Unit) {
    var tab by rememberSaveable { mutableIntStateOf(0) }
    val context = LocalContext.current
    val pushRegistrar: PushRegistrarViewModel = hiltViewModel()
    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { }
    val openLink: (String) -> Unit = { link -> tab = tabForLink(link) }
    LaunchedEffect(Unit) {
        if (
            Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            permissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        pushRegistrar.register(context)
        DeepLinkBus.links.collect { link -> tab = tabForLink(link) }
    }
    Scaffold(
        bottomBar = {
            ScrollableTabRow(selectedTabIndex = tab, edgePadding = 0.dp) {
                Tab(selected = tab == 0, onClick = { tab = 0 }, text = { Text("Profile") })
                Tab(selected = tab == 1, onClick = { tab = 1 }, text = { Text("Venues") })
                Tab(selected = tab == 2, onClick = { tab = 2 }, text = { Text("Discover") })
                Tab(selected = tab == 3, onClick = { tab = 3 }, text = { Text("Clubs") })
                Tab(selected = tab == 4, onClick = { tab = 4 }, text = { Text("Events") })
                Tab(selected = tab == 5, onClick = { tab = 5 }, text = { Text("Trainers") })
                Tab(selected = tab == 6, onClick = { tab = 6 }, text = { Text("Feed") })
                Tab(selected = tab == 7, onClick = { tab = 7 }, text = { Text("Messages") })
                Tab(selected = tab == 8, onClick = { tab = 8 }, text = { Text("Check-ins") })
                Tab(selected = tab == 9, onClick = { tab = 9 }, text = { Text("Moments") })
                Tab(selected = tab == 10, onClick = { tab = 10 }, text = { Text("Safety") })
                Tab(selected = tab == 11, onClick = { tab = 11 }, text = { Text("Alerts") })
                Tab(selected = tab == 12, onClick = { tab = 12 }, text = { Text("Account") })
            }
        },
    ) { contentPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(contentPadding),
        ) {
            when (tab) {
                0 -> ProfileScreen()
                1 -> VenuesScreen(mapStyleUrl = BuildConfig.MAP_STYLE_URL)
                2 -> DiscoverScreen()
                3 -> CommunitiesScreen()
                4 -> EventsScreen()
                5 -> TrainersScreen()
                6 -> FeedScreen()
                7 -> MessagesScreen(realtimeUrl = BuildConfig.REALTIME_URL)
                8 -> CheckInScreen()
                9 -> MomentsScreen()
                10 -> SafetyScreen()
                11 -> NotificationsScreen(onOpenLink = openLink)
                else -> SettingsScreen(onSignedOut = onSignedOut)
            }
        }
    }
}

@Composable
private fun VerificationScreen(
    busy: Boolean,
    notice: String?,
    onResend: (String) -> Unit,
    onCheck: () -> Unit,
    onSignOut: () -> Unit,
) {
    var email by remember { mutableStateOf("") }
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Verify your email", style = MaterialTheme.typography.headlineMedium)
            Text(
                "We sent a verification link to your address. Open it on this phone, then check again. " +
                    "Posting, messaging and profile setup unlock after verification.",
                style = MaterialTheme.typography.bodyMedium,
            )
            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text("Email address") },
                singleLine = true,
            )
            Button(
                onClick = { onResend(email) },
                enabled = !busy,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (busy) "Sending…" else "Resend verification email")
            }
            Button(
                onClick = onCheck,
                enabled = !busy,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("I've verified — check again")
            }
            notice?.let {
                Text(it, style = MaterialTheme.typography.bodySmall)
            }
            TextButton(onClick = onSignOut, enabled = !busy) {
                Text("Sign out")
            }
        }
    }
}

@Composable
private fun Splash() {
    Box(
        modifier = Modifier.fillMaxSize(),
        contentAlignment = Alignment.Center,
    ) {
        CircularProgressIndicator()
    }
}
