package com.swolo.app

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.Face
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.compose.foundation.shape.RoundedCornerShape
import com.swolo.app.demo.DemoMode
import com.swolo.core.ui.components.SwoloBackground
import com.swolo.core.ui.components.SwoloBottomBar
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.components.SwoloCard
import com.swolo.core.ui.components.SwoloField
import com.swolo.core.ui.components.SwoloHeader
import com.swolo.core.ui.components.SwoloDivider
import com.swolo.core.ui.components.SwoloListRow
import com.swolo.core.ui.components.SwoloNotice
import com.swolo.core.ui.components.SwoloPrimaryButton
import com.swolo.core.ui.components.SwoloSecondaryButton
import com.swolo.core.ui.components.SwoloTabItem
import com.swolo.core.ui.theme.SwoloDisplayStyle
import com.swolo.core.ui.theme.SwoloSpacing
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
import com.swolo.feature.profile.MemberProfileScreen
import com.swolo.feature.profile.ProfileScreen
import com.swolo.feature.safety.SafetyScreen
import com.swolo.feature.billing.ProductsScreen
import com.swolo.feature.billing.PurchaseScreen
import com.swolo.feature.settings.NotificationsScreen
import com.swolo.feature.settings.SettingsScreen
import com.swolo.feature.trainers.TrainersScreen
import com.swolo.feature.venues.VenuesScreen

@Composable
fun SwoloApp(viewModel: SessionViewModel = hiltViewModel()) {
    val session by viewModel.state.collectAsState()
    // TEST MODE signs in once at launch so the app opens straight into the
    // shell. Signing out keeps the tester on the auth screen, where any
    // credentials work.
    var demoEntered by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(session) {
        if (DemoMode.active) {
            // A restored session never passed through Unauthenticated, so mark
            // it entered here. Otherwise a later sign-out would sign straight
            // back in instead of keeping the tester on the auth screen.
            if (session is SessionState.Authenticated) demoEntered = true
            if (!demoEntered && session is SessionState.Unauthenticated) {
                demoEntered = true
                viewModel.signInForDemo()
            }
        }
    }
    SwoloTheme {
        Box(modifier = Modifier.fillMaxSize()) {
            when (val current = session) {
                SessionState.Launching -> Splash()
                SessionState.Unauthenticated -> AuthScreen(viewModel, demoHint = DemoMode.active)
                is SessionState.Authenticated -> SignedIn(
                    userId = current.userId,
                    onSignedOut = viewModel::logout,
                )
            }
            if (DemoMode.active) {
                Text(
                    text = "TEST MODE",
                    style = MaterialTheme.typography.labelSmall,
                    color = SwoloColors.Ink,
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .statusBarsPadding()
                        .padding(8.dp)
                        .clip(RoundedCornerShape(50))
                        .background(SwoloColors.Accent)
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                )
            }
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
        ui.error != null -> SwoloBackground {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(SwoloSpacing.Screen),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    text = "Something went wrong",
                    style = SwoloDisplayStyle,
                    color = SwoloColors.TextPrimary,
                )
                Spacer(Modifier.height(12.dp))
                SwoloCard {
                    Text(
                        text = ui.error.orEmpty(),
                        style = MaterialTheme.typography.bodyMedium,
                        color = SwoloColors.TextSecondary,
                    )
                }
                Spacer(Modifier.height(16.dp))
                SwoloPrimaryButton(text = "Try again", onClick = { viewModel.load() })
            }
        }
        !ui.emailVerified -> VerificationScreen(
            busy = ui.verificationBusy,
            notice = ui.verificationNotice,
            onResend = viewModel::resendVerification,
            onVerify = viewModel::verifyEmail,
            onCheck = viewModel::load,
            onSignOut = onSignedOut,
        )
        !ui.onboardingComplete -> OnboardingScreen(onComplete = { viewModel.load() })
        else -> AccountShell(userId = userId, onSignedOut = onSignedOut)
    }
}

/** Route names are stable and appear in deep links and navigation tests. */
internal val shellRoutes = listOf(
    "feed",
    "explore",
    "moments",
    "messages",
    "profile",
    "venues",
    "discover",
    "clubs",
    "events",
    "trainers",
    "checkins",
    "safety",
    "alerts",
    "account",
)

/**
 * Maps an in-app link or a push payload to a shell route. It reads the host
 * without `android.net.Uri` so the mapping is testable on the JVM.
 */
internal fun routeForLink(link: String): String {
    val host = link
        .substringAfter("://", link)
        .substringBefore('/')
        .substringBefore('?')
        .lowercase()
    return when (host) {
        "conversation", "message", "messages" -> "messages"
        "club", "crew", "community" -> "clubs"
        "event", "rsvp" -> "events"
        "trainer", "booking", "professional" -> "trainers"
        "product", "purchase" -> {
            val id = link.substringAfter("product/", "").substringBefore('?').substringBefore('/')
            if (id.isNotBlank()) "purchase/$id" else "trainers"
        }
        "venue" -> "venues"
        "post", "moment", "hashtag" -> "feed"
        "safety", "appeal", "privacy" -> "safety"
        "notifications" -> "alerts"
        // The member host carries a user id. There is no by-id profile endpoint
        // yet, so the link lands on Discover where the member can be searched.
        "member" -> {
            val handle = link.substringAfter("member/", "")
                .substringBefore('?')
                .substringBefore('/')
            val looksLikeId = handle.matches(
                Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"),
            )
            if (handle.isNotBlank() && !looksLikeId) "member/$handle" else "discover"
        }
        else -> "discover"
    }
}

/**
 * The five primary destinations. Everything else lives inside one of them:
 * venues, people, clubs, events and coaching sit under Explore; check-ins,
 * alerts, safety and account settings sit under Profile or the Feed header.
 */
internal val tabRoutes = listOf("feed", "explore", "moments", "messages", "profile")

private val shellTabs = listOf(
    SwoloTabItem("Feed", Icons.Filled.Home),
    SwoloTabItem("Explore", Icons.Filled.Search),
    SwoloTabItem("Moments", Icons.Filled.Add),
    SwoloTabItem("Messages", Icons.Filled.Email),
    SwoloTabItem("Profile", Icons.Filled.Person),
)

/** Maps any route to the primary destination that owns it. */
internal fun tabForRoute(route: String?): Int = when (route?.substringBefore('/')) {
    "explore", "venues", "discover", "clubs", "events", "trainers", "member" -> 1
    "moments" -> 2
    "messages" -> 3
    "profile", "checkins", "safety", "account", "products", "purchase" -> 4
    "feed", "alerts" -> 0
    else -> 0
}

@Composable
private fun AccountShell(userId: String, onSignedOut: () -> Unit) {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route
    val selectedIndex = tabForRoute(currentRoute)
    val context = LocalContext.current
    val pushRegistrar: PushRegistrarViewModel = hiltViewModel()
    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { }

    androidx.activity.compose.BackHandler(enabled = currentRoute !in tabRoutes) {
        // Secondary pages pop back to the destination that opened them. A tab
        // root keeps the platform default so Back returns to Feed, then exits.
        navController.popBackStack()
    }

    LaunchedEffect(Unit) {
        if (
            Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            permissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        pushRegistrar.register(context)
        DeepLinkBus.links.collect { link -> openRoute(navController, routeForLink(link)) }
    }
    // Each destination paints its own SwoloBackground, so the shell contributes
    // only the base ink and the floating bar.
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(SwoloColors.Ink),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding(),
        ) {
            NavHost(
                navController = navController,
                startDestination = tabRoutes.first(),
                modifier = Modifier.fillMaxSize(),
            ) {
                composable("feed") {
                    FeedScreen(
                        onOpenAlerts = { openRoute(navController, "alerts") },
                    )
                }
                composable("explore") {
                    ExploreScreen(
                        onOpen = { route -> openRoute(navController, route) },
                    )
                }
                composable("profile") {
                    ProfileScreen(
                        onOpenAccount = { openRoute(navController, "account") },
                        onOpenCheckIns = { openRoute(navController, "checkins") },
                        onOpenAlerts = { openRoute(navController, "alerts") },
                        onOpenSafety = { openRoute(navController, "safety") },
                    )
                }
                composable("venues") { VenuesScreen(mapStyleUrl = BuildConfig.MAP_STYLE_URL) }
                composable("discover") {
                    DiscoverScreen(
                        onOpenMember = { username -> openRoute(navController, "member/$username") },
                    )
                }
                composable("member/{username}") { entry ->
                    MemberProfileScreen(
                        username = entry.arguments?.getString("username").orEmpty(),
                        onBack = { navController.popBackStack() },
                    )
                }
                composable("clubs") { CommunitiesScreen() }
                composable("events") { EventsScreen() }
                composable("trainers") { TrainersScreen() }
                composable("products") {
                    ProductsScreen(
                        onSelect = { id -> openRoute(navController, "purchase/$id") },
                    )
                }
                composable("purchase/{productId}") {
                    PurchaseScreen(onBack = { navController.popBackStack() })
                }
                composable("messages") { MessagesScreen(realtimeUrl = BuildConfig.REALTIME_URL) }
                composable("checkins") { CheckInScreen() }
                composable("moments") { MomentsScreen(viewerId = userId) }
                composable("safety") { SafetyScreen() }
                composable("alerts") {
                    NotificationsScreen(
                        onOpenLink = { link -> openRoute(navController, routeForLink(link)) },
                    )
                }
                composable("account") {
                    SettingsScreen(
                        onSignedOut = onSignedOut,
                        onOpenProducts = { openRoute(navController, "products") },
                    )
                }
            }
        }
        SwoloBottomBar(
            items = shellTabs,
            selectedIndex = selectedIndex,
            onSelect = { index -> selectTab(navController, tabRoutes[index]) },
            modifier = Modifier.align(Alignment.BottomCenter),
        )
    }
}

/** Primary destinations replace each other, so Back never walks through tabs. */
private fun selectTab(navController: NavHostController, route: String) {
    navController.navigate(route) {
        popUpTo(tabRoutes.first()) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
}

private data class ExploreSection(
    val title: String,
    val caption: String,
    val route: String,
    val icon: androidx.compose.ui.graphics.vector.ImageVector,
)

/**
 * Explore: one destination for people, places, clubs, activities and coaching.
 * Each section keeps its own screen, header and filters; the hub supplies one
 * clear way in, so no screen shows two sets of filters at once.
 */
@Composable
private fun ExploreScreen(onOpen: (String) -> Unit) {
    val sections = listOf(
        ExploreSection("People", "Members, partners, connections", "discover", Icons.Filled.Person),
        ExploreSection("Places", "Venues, maps and check-in", "venues", Icons.Filled.Place),
        ExploreSection("Clubs & crews", "Communities you train with", "clubs", Icons.Filled.Star),
        ExploreSection("Activities", "Sessions, events, open invites", "events", Icons.Filled.DateRange),
        ExploreSection("Coaching", "Trainers and professionals", "trainers", Icons.Filled.Face),
    )
    SwoloBackground {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = SwoloSpacing.Screen)
                .padding(top = 8.dp, bottom = SwoloSpacing.BottomBarInset),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            SwoloHeader(title = "Explore", eyebrow = "Find your next session")
            SwoloCard(padding = 10.dp) {
                sections.forEachIndexed { index, section ->
                    if (index > 0) SwoloDivider()
                    SwoloListRow(
                        title = section.title,
                        caption = section.caption,
                        icon = section.icon,
                        onClick = { onOpen(section.route) },
                    )
                }
            }
        }
    }
}

/**
 * Tabs push onto the real stack, so Back returns to the previous tab and then
 * leaves the app. `launchSingleTop` stops a repeated tap from stacking copies.
 */
private fun openRoute(navController: NavHostController, route: String) {
    if (navController.currentDestination?.route == route) return
    navController.navigate(route) { launchSingleTop = true }
}

@Composable
private fun VerificationScreen(
    busy: Boolean,
    notice: String?,
    onResend: (String) -> Unit,
    onVerify: (String) -> Unit,
    onCheck: () -> Unit,
    onSignOut: () -> Unit,
) {
    var email by remember { mutableStateOf("") }
    var link by remember { mutableStateOf("") }
    SwoloBackground {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .imePadding()
                .padding(horizontal = SwoloSpacing.Screen)
                .padding(top = 24.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            SwoloHeader(title = "Verify your email", eyebrow = "One step left")
            SwoloCard {
                Text(
                    text = "We sent a verification link to your address.",
                    style = MaterialTheme.typography.headlineSmall,
                    color = SwoloColors.TextPrimary,
                )
                Text(
                    text = "Open the link on this phone, then check again. Posting, " +
                        "messaging and profile setup unlock after verification.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
            }
            SwoloField(
                value = email,
                onValueChange = { email = it },
                label = "Email address",
            )
            SwoloPrimaryButton(
                text = if (busy) "Sending…" else "Resend verification email",
                onClick = { onResend(email) },
                enabled = !busy,
                loading = busy,
            )
            SwoloField(
                value = link,
                onValueChange = { link = it },
                label = "Verification link or token",
                supportingText = "Open the email, copy the swolo:// link and paste it here.",
            )
            SwoloSecondaryButton(
                text = "Verify this link",
                onClick = { onVerify(link) },
                enabled = !busy && link.isNotBlank(),
            )
            SwoloSecondaryButton(
                text = "I've verified — check again",
                onClick = onCheck,
                enabled = !busy,
            )
            notice?.let { SwoloNotice(text = it) }
            TextButton(onClick = onSignOut, enabled = !busy, modifier = Modifier.align(Alignment.CenterHorizontally)) {
                Text("Sign out", color = SwoloColors.TextTertiary)
            }
        }
    }
}

@Composable
private fun Splash() {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(SwoloColors.Ink),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                text = "SWOLO",
                style = SwoloDisplayStyle.copy(fontSize = 34.sp, letterSpacing = 4.sp),
                color = SwoloColors.TextPrimary,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(16.dp))
            CircularProgressIndicator(color = SwoloColors.Accent, strokeWidth = 2.dp)
        }
    }
}
