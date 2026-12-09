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
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel

@OptIn(ExperimentalMaterial3Api::class)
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

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Check-ins") },
                actions = {
                    TextButton(onClick = { statusOpen = true }) { Text("Status") }
                    TextButton(onClick = viewModel::load) { Text("Refresh") }
                },
            )
        },
    ) { padding ->
        Column(
            Modifier.fillMaxSize().padding(padding).verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            state.error?.let {
                Text(it, color = MaterialTheme.colorScheme.error)
            }
            state.notice?.let {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(it, modifier = Modifier.weight(1f))
                    TextButton(onClick = viewModel::clearNotice) { Text("Dismiss") }
                }
            }
            val active = state.history.firstOrNull { it.active }
            if (active != null) {
                Column(
                    Modifier.fillMaxWidth()
                        .background(MaterialTheme.colorScheme.primaryContainer, MaterialTheme.shapes.medium)
                        .padding(12.dp),
                ) {
                    Text("Training now at ${active.venue.name}", fontWeight = FontWeight.SemiBold)
                    Text(
                        "${if (active.verification == "proximity_verified") "Location verified" else "Self-reported"} · " +
                            "visible to ${active.visibility} · ends ${active.expiresAt.take(19).replace('T', ' ')}",
                        style = MaterialTheme.typography.bodySmall,
                    )
                    OutlinedButton(onClick = { viewModel.cancel(active) }) { Text("End check-in") }
                }
            } else {
                Text("Check in at a venue", style = MaterialTheme.typography.titleMedium)
                Box {
                    OutlinedButton(onClick = { venueMenu = true }, modifier = Modifier.fillMaxWidth()) {
                        Text(state.selectedVenue?.let { "${it.name}, ${it.city}" } ?: "Choose a venue")
                    }
                    DropdownMenu(expanded = venueMenu, onDismissRequest = { venueMenu = false }) {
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
                Text("Audience", style = MaterialTheme.typography.labelLarge)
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
                        FilterChip(
                            selected = state.visibility == value,
                            onClick = { viewModel.setVisibility(value) },
                            label = { Text(label) },
                        )
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Verify with my location", fontWeight = FontWeight.SemiBold)
                        Text(
                            "One foreground fix confirms you are near the venue. SWOLO does not record continuous movement.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                    Switch(
                        checked = state.useLocation,
                        onCheckedChange = viewModel::setUseLocation,
                    )
                }
                if (state.useLocation && locationDenied) {
                    Text(
                        "Location is unavailable. This check-in will be self-reported instead.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                Text("Duration: ${state.durationMinutes} minutes")
                Slider(
                    value = state.durationMinutes.toFloat(),
                    onValueChange = { viewModel.setDuration(it.toInt()) },
                    valueRange = 15f..720f,
                )
                OutlinedTextField(
                    value = state.note,
                    onValueChange = viewModel::setNote,
                    label = { Text("Optional note") },
                    modifier = Modifier.fillMaxWidth(),
                )
                Button(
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
                    modifier = Modifier.fillMaxWidth(),
                ) { Text(if (state.busy) "Checking in…" else "Check in") }
            }

            state.status?.let { status ->
                HorizontalDivider()
                Text("Active status", style = MaterialTheme.typography.titleMedium)
                Text(
                    "${status.kind.replace('_', ' ')} · visible to ${status.audience} · ends ${status.expiresAt.take(19).replace('T', ' ')}",
                )
                OutlinedButton(onClick = viewModel::clearStatus) { Text("Clear status") }
            }

            HorizontalDivider()
            Text("History", style = MaterialTheme.typography.titleMedium)
            if (state.loading && state.history.isEmpty()) {
                Box(Modifier.fillMaxWidth().padding(20.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
            }
            if (!state.loading && state.history.isEmpty()) {
                Text("No check-ins yet.")
            }
            state.history.forEach { item ->
                Column(Modifier.fillMaxWidth()) {
                    Text(item.venue.name, fontWeight = FontWeight.SemiBold)
                    Text(
                        "${item.createdAt.take(19).replace('T', ' ')} · ${item.endedReason ?: if (item.active) "active" else "ended"} · " +
                            (item.proximityDistanceM?.let { "$it m proximity" } ?: "self-reported"),
                        style = MaterialTheme.typography.bodySmall,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (item.active) {
                            TextButton(onClick = { viewModel.cancel(item) }) { Text("End") }
                        }
                        TextButton(onClick = { viewModel.deleteHistory(item) }) { Text("Delete history") }
                    }
                    HorizontalDivider()
                }
            }
            Text(
                "Routine learning is optional and uses only authorised check-ins and attended events. " +
                    "It can be reset in Account → Privacy. Detailed routines are never public.",
                style = MaterialTheme.typography.bodySmall,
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
        title = { Text("Active status") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(
                    "training_now" to "Training now",
                    "at_gym" to "At the gym",
                    "open_to_session" to "Available for a session",
                    "finished" to "Finished training",
                ).forEach { (value, label) ->
                    FilterChip(
                        selected = state.statusKind == value,
                        onClick = { onKind(value) },
                        label = { Text(label) },
                    )
                }
                Text("Audience", style = MaterialTheme.typography.labelLarge)
                listOf(
                    "private" to "Only me",
                    "connections" to "Connections",
                    "followers" to "Followers",
                    "public" to "Everyone",
                ).forEach { (value, label) ->
                    FilterChip(
                        selected = state.statusAudience == value,
                        onClick = { onAudience(value) },
                        label = { Text(label) },
                    )
                }
                Text("Expires in ${state.statusTtl} minutes")
                Slider(
                    value = state.statusTtl.toFloat(),
                    onValueChange = { onTtl(it.toInt()) },
                    valueRange = 15f..240f,
                )
                OutlinedTextField(
                    value = state.statusNote,
                    onValueChange = onNote,
                    label = { Text("Optional note") },
                    modifier = Modifier.fillMaxWidth(),
                )
                Text(
                    "Precise coordinates are never exposed. A status is always temporary.",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        },
        confirmButton = { Button(onClick = onPublish, enabled = !state.busy) { Text("Publish") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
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
