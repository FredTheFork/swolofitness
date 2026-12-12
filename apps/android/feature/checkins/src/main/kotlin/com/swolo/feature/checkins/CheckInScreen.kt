package com.swolo.feature.checkins

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Looper
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import com.swolo.core.ui.components.SwoloBackground
import com.swolo.core.ui.components.SwoloCard
import com.swolo.core.ui.components.SwoloChip
import com.swolo.core.ui.components.SwoloEmpty
import com.swolo.core.ui.components.SwoloField
import com.swolo.core.ui.components.SwoloHeader
import com.swolo.core.ui.components.SwoloIconButton
import com.swolo.core.ui.components.SwoloLoading
import com.swolo.core.ui.components.SwoloNotice
import com.swolo.core.ui.components.SwoloPrimaryButton
import com.swolo.core.ui.components.SwoloSecondaryButton
import com.swolo.core.ui.components.SwoloSectionHeader
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloSpacing

@Composable
fun CheckInScreen(viewModel: CheckInViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsState()
    val context = LocalContext.current
    var venueMenu by remember { mutableStateOf(false) }
    var statusOpen by remember { mutableStateOf(false) }
    var locationDenied by remember { mutableStateOf(false) }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) {
            locationDenied = false
            currentLocation(context) { lat, lng -> viewModel.checkIn(lat to lng) }
        } else {
            locationDenied = true
            viewModel.checkIn(null)
        }
    }

    SwoloBackground {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = SwoloSpacing.Screen)
                .padding(top = 8.dp, bottom = SwoloSpacing.BottomBarInset),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            SwoloHeader(
                title = "Check-ins",
                eyebrow = "Where you train",
                actions = {
                    SwoloChip(
                        text = "Status",
                        selected = false,
                        onClick = { statusOpen = true },
                    )
                    Box(Modifier.width(8.dp))
                    SwoloIconButton(
                        icon = Icons.Filled.Refresh,
                        contentDescription = "Refresh",
                        onClick = viewModel::load,
                    )
                },
            )

            state.error?.let {
                SwoloNotice(text = it, isError = true)
            }
            state.notice?.let {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.weight(1f)) { SwoloNotice(text = it) }
                    TextButton(onClick = viewModel::clearNotice) {
                        Text("Dismiss", color = SwoloColors.TextSecondary)
                    }
                }
            }

            val active = state.history.firstOrNull { it.active }
            if (active != null) {
                SwoloCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            Modifier
                                .width(8.dp)
                                .then(Modifier)
                                .background(SwoloColors.Accent, CircleShape)
                                .padding(4.dp),
                        )
                        Text(
                            text = "Training now",
                            style = MaterialTheme.typography.labelMedium,
                            color = SwoloColors.Accent,
                            modifier = Modifier.padding(start = 10.dp),
                        )
                    }
                    Text(
                        text = active.venue.name,
                        style = MaterialTheme.typography.displaySmall,
                        color = SwoloColors.TextPrimary,
                    )
                    Text(
                        text = (if (active.verification == "proximity_verified") {
                            "Location verified"
                        } else {
                            "Self-reported"
                        }) + " · visible to ${active.visibility} · ends " +
                            active.expiresAt.take(19).replace('T', ' '),
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                    SwoloSecondaryButton(
                        text = "End check-in",
                        onClick = { viewModel.cancel(active) },
                    )
                }
            } else {
                SwoloCard {
                    Text(
                        text = "Check in at a venue",
                        style = MaterialTheme.typography.headlineLarge,
                        color = SwoloColors.TextPrimary,
                    )
                    Box {
                        SwoloSecondaryButton(
                            text = state.selectedVenue?.let { "${it.name}, ${it.city}" }
                                ?: "Choose a venue",
                            onClick = { venueMenu = true },
                        )
                        DropdownMenu(
                            expanded = venueMenu,
                            onDismissRequest = { venueMenu = false },
                        ) {
                            state.venues.forEach { venue ->
                                DropdownMenuItem(
                                    text = { Text("${venue.name} · ${venue.city}") },
                                    onClick = {
                                        viewModel.selectVenue(venue)
                                        venueMenu = false
                                    },
                                )
                            }
                        }
                    }
                    Text(
                        text = "Audience",
                        style = MaterialTheme.typography.labelMedium,
                        color = SwoloColors.TextTertiary,
                    )
                    Row(
                        Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        listOf(
                            "private" to "Only me",
                            "connections" to "Connections",
                            "followers" to "Followers",
                            "public" to "Everyone",
                        ).forEach { (value, label) ->
                            SwoloChip(
                                text = label,
                                selected = state.visibility == value,
                                onClick = { viewModel.setVisibility(value) },
                            )
                        }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                text = "Verify with my location",
                                style = MaterialTheme.typography.titleMedium,
                                color = SwoloColors.TextPrimary,
                            )
                            Text(
                                text = "One foreground fix confirms you are near the venue. " +
                                    "SWOLO does not record continuous movement.",
                                style = MaterialTheme.typography.bodySmall,
                                color = SwoloColors.TextSecondary,
                            )
                        }
                        Switch(
                            checked = state.useLocation,
                            onCheckedChange = viewModel::setUseLocation,
                            colors = SwitchDefaults.colors(
                                checkedThumbColor = SwoloColors.TextInverse,
                                checkedTrackColor = SwoloColors.Accent,
                                uncheckedThumbColor = SwoloColors.TextSecondary,
                                uncheckedTrackColor = SwoloColors.InkRaised,
                                uncheckedBorderColor = SwoloColors.Hairline,
                            ),
                        )
                    }
                    if (state.useLocation && locationDenied) {
                        SwoloNotice(
                            text = "Location is unavailable. This check-in will be " +
                                "self-reported instead.",
                        )
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = "Duration",
                            style = MaterialTheme.typography.bodyLarge,
                            color = SwoloColors.TextSecondary,
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            text = "${state.durationMinutes} min",
                            style = MaterialTheme.typography.titleMedium,
                            color = SwoloColors.TextPrimary,
                        )
                    }
                    Slider(
                        value = state.durationMinutes.toFloat(),
                        onValueChange = { viewModel.setDuration(it.toInt()) },
                        valueRange = 15f..720f,
                        colors = SliderDefaults.colors(
                            thumbColor = SwoloColors.Paper,
                            activeTrackColor = SwoloColors.Paper,
                            inactiveTrackColor = SwoloColors.Hairline,
                        ),
                    )
                    SwoloField(
                        value = state.note,
                        onValueChange = viewModel::setNote,
                        label = "Optional note",
                    )
                    SwoloPrimaryButton(
                        text = if (state.busy) "Checking in…" else "Check in",
                        onClick = {
                            if (state.useLocation && ContextCompat.checkSelfPermission(
                                    context,
                                    Manifest.permission.ACCESS_COARSE_LOCATION,
                                ) == PackageManager.PERMISSION_GRANTED
                            ) {
                                currentLocation(context) { lat, lng -> viewModel.checkIn(lat to lng) }
                            } else if (state.useLocation) {
                                permissionLauncher.launch(Manifest.permission.ACCESS_COARSE_LOCATION)
                            } else {
                                viewModel.checkIn(null)
                            }
                        },
                        enabled = !state.busy && state.selectedVenue != null,
                        loading = state.busy,
                    )
                }
            }

            state.status?.let { status ->
                SwoloCard {
                    SwoloSectionHeader("Active status")
                    Text(
                        text = "${status.kind.replace('_', ' ')} · visible to " +
                            "${status.audience} · ends " +
                            status.expiresAt.take(19).replace('T', ' '),
                        style = MaterialTheme.typography.bodyMedium,
                        color = SwoloColors.TextSecondary,
                    )
                    SwoloSecondaryButton(
                        text = "Clear status",
                        onClick = viewModel::clearStatus,
                    )
                }
            }

            SwoloSectionHeader("History")
            if (state.loading && state.history.isEmpty()) {
                SwoloLoading()
            }
            if (!state.loading && state.history.isEmpty()) {
                SwoloEmpty(
                    title = "No check-ins yet",
                    message = "Check in at a venue you actually train at to build your history.",
                )
            }
            state.history.forEach { item ->
                SwoloCard {
                    Text(
                        text = item.venue.name,
                        style = MaterialTheme.typography.headlineMedium,
                        color = SwoloColors.TextPrimary,
                    )
                    Text(
                        text = "${item.createdAt.take(19).replace('T', ' ')} · " +
                            (item.endedReason ?: if (item.active) "active" else "ended") +
                            " · " + (item.proximityDistanceM?.let { "$it m proximity" }
                                ?: "self-reported"),
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextTertiary,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (item.active) {
                            SwoloChip(
                                text = "End",
                                selected = true,
                                onClick = { viewModel.cancel(item) },
                            )
                        }
                        SwoloChip(
                            text = "Delete history",
                            selected = false,
                            onClick = { viewModel.deleteHistory(item) },
                        )
                    }
                }
            }
            Text(
                text = "Routine learning is optional and uses only authorised check-ins and " +
                    "attended events. It can be reset in Account → Privacy. Detailed routines " +
                    "are never public.",
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextTertiary,
            )
        }
    }

    if (statusOpen) {
        StatusDialog(
            state = state,
            onKind = viewModel::setStatusKind,
            onAudience = viewModel::setStatusAudience,
            onTtl = viewModel::setStatusTtl,
            onNote = viewModel::setStatusNote,
            onDismiss = { statusOpen = false },
            onPublish = {
                viewModel.publishStatus()
                statusOpen = false
            },
        )
    }
}

@Composable
private fun StatusDialog(
    state: CheckInUiState,
    onKind: (String) -> Unit,
    onAudience: (String) -> Unit,
    onTtl: (Int) -> Unit,
    onNote: (String) -> Unit,
    onDismiss: () -> Unit,
    onPublish: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = SwoloColors.InkElevated,
        title = { Text("Active status", color = SwoloColors.TextPrimary) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(
                    "training_now" to "Training now",
                    "at_gym" to "At the gym",
                    "open_to_session" to "Available for a session",
                    "finished" to "Finished training",
                ).forEach { (value, label) ->
                    SwoloChip(
                        text = label,
                        selected = state.statusKind == value,
                        onClick = { onKind(value) },
                    )
                }
                Text(
                    text = "Audience",
                    style = MaterialTheme.typography.labelMedium,
                    color = SwoloColors.TextTertiary,
                )
                listOf(
                    "private" to "Only me",
                    "connections" to "Connections",
                    "followers" to "Followers",
                    "public" to "Everyone",
                ).forEach { (value, label) ->
                    SwoloChip(
                        text = label,
                        selected = state.statusAudience == value,
                        onClick = { onAudience(value) },
                    )
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = "Expires in",
                        style = MaterialTheme.typography.bodyLarge,
                        color = SwoloColors.TextSecondary,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        text = "${state.statusTtl} min",
                        style = MaterialTheme.typography.titleMedium,
                        color = SwoloColors.TextPrimary,
                    )
                }
                Slider(
                    value = state.statusTtl.toFloat(),
                    onValueChange = { onTtl(it.toInt()) },
                    valueRange = 15f..240f,
                    colors = SliderDefaults.colors(
                        thumbColor = SwoloColors.Paper,
                        activeTrackColor = SwoloColors.Paper,
                        inactiveTrackColor = SwoloColors.Hairline,
                    ),
                )
                SwoloField(
                    value = state.statusNote,
                    onValueChange = onNote,
                    label = "Optional note",
                )
                Text(
                    text = "Precise coordinates are never exposed. A status is always temporary.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextTertiary,
                )
                HorizontalDivider(color = SwoloColors.Hairline)
            }
        },
        confirmButton = {
            Box(Modifier.width(140.dp)) {
                SwoloPrimaryButton(
                    text = "Publish",
                    onClick = onPublish,
                    enabled = !state.busy,
                    loading = state.busy,
                )
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel", color = SwoloColors.TextSecondary)
            }
        },
    )
}

@SuppressLint("MissingPermission")
private fun currentLocation(context: Context, onResult: (Double, Double) -> Unit) {
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) !=
        PackageManager.PERMISSION_GRANTED
    ) return
    val manager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return
    val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
    val last = providers.mapNotNull { runCatching { manager.getLastKnownLocation(it) }.getOrNull() }
        .maxByOrNull(Location::getTime)
    if (last != null && System.currentTimeMillis() - last.time < 10 * 60_000) {
        onResult(last.latitude, last.longitude)
        return
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        manager.getCurrentLocation(LocationManager.NETWORK_PROVIDER, null, context.mainExecutor) { fix ->
            if (fix != null) onResult(fix.latitude, fix.longitude)
        }
        return
    }
    val listener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
            manager.removeUpdates(this)
            onResult(location.latitude, location.longitude)
        }
        override fun onProviderEnabled(provider: String) = Unit
        override fun onProviderDisabled(provider: String) = Unit
    }
    manager.requestSingleUpdate(LocationManager.NETWORK_PROVIDER, listener, Looper.getMainLooper())
}
