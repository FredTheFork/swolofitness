package com.swolo.feature.venues

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.graphics.PointF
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
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.PropertyFactory.circleColor
import org.maplibre.android.style.layers.PropertyFactory.circleRadius
import org.maplibre.android.style.layers.PropertyFactory.circleStrokeColor
import org.maplibre.android.style.layers.PropertyFactory.circleStrokeWidth
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.Feature
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.Point

private const val VENUE_SOURCE = "swolo-venues"
private const val VENUE_LAYER = "swolo-venue-circles"
private const val LOCATION_SOURCE = "swolo-location-source"
private const val LOCATION_LAYER = "swolo-location-circle"
private const val EVENT_SOURCE = "swolo-event-source"
private const val EVENT_LAYER = "swolo-event-circles"
private const val CLUB_SOURCE = "swolo-club-source"
private const val CLUB_LAYER = "swolo-club-circles"

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VenuesScreen(
    mapStyleUrl: String,
    viewModel: VenuesViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsState()
    val context = LocalContext.current
    var locationDenied by remember { mutableStateOf(false) }
    var showTypeMenu by remember { mutableStateOf(false) }
    var showActivityMenu by remember { mutableStateOf(false) }
    var showSortMenu by remember { mutableStateOf(false) }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) {
            locationDenied = false
            currentLocation(context) { latitude, longitude ->
                viewModel.useLocation(latitude, longitude)
            }
        } else {
            locationDenied = true
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                Text("Find a place to train", style = MaterialTheme.typography.headlineSmall)
                Text(
                    "Search by name, town or venue type. Location is optional and requested only when you tap the button.",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
        item {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                OutlinedTextField(
                    value = state.query,
                    onValueChange = viewModel::setQuery,
                    label = { Text("Venue, town or postcode") },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Text),
                )
                Button(onClick = { viewModel.search() }) { Text("Search") }
            }
        }
        item {
            Row(
                modifier = Modifier
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box {
                    FilterChip(
                        selected = state.venueType != null,
                        onClick = { showTypeMenu = true },
                        label = {
                            Text(
                                state.venueType?.let { type ->
                                    VENUE_TYPES.firstOrNull { it.first == type }?.second ?: type
                                } ?: "Type",
                            )
                        },
                    )
                    DropdownMenu(
                        expanded = showTypeMenu,
                        onDismissRequest = { showTypeMenu = false },
                    ) {
                        DropdownMenuItem(
                            text = { Text("Any type") },
                            onClick = {
                                viewModel.setType(null)
                                showTypeMenu = false
                            },
                        )
                        VENUE_TYPES.forEach { (value, label) ->
                            DropdownMenuItem(
                                text = { Text(label) },
                                onClick = {
                                    viewModel.setType(value)
                                    showTypeMenu = false
                                },
                            )
                        }
                    }
                }
                Box {
                    FilterChip(
                        selected = state.activityId != null,
                        onClick = { showActivityMenu = true },
                        label = {
                            Text(
                                state.taxonomy.firstOrNull { it.id == state.activityId }?.name
                                    ?: "Activity",
                            )
                        },
                    )
                    DropdownMenu(
                        expanded = showActivityMenu,
                        onDismissRequest = { showActivityMenu = false },
                    ) {
                        DropdownMenuItem(
                            text = { Text("Any activity") },
                            onClick = {
                                viewModel.setActivity(null)
                                showActivityMenu = false
                            },
                        )
                        state.taxonomy.take(80).forEach { node ->
                            DropdownMenuItem(
                                text = { Text(node.name) },
                                onClick = {
                                    viewModel.setActivity(node.id)
                                    showActivityMenu = false
                                },
                            )
                        }
                    }
                }
                Box {
                    FilterChip(
                        selected = state.sort != null,
                        onClick = { showSortMenu = true },
                        label = { Text(state.sort?.replaceFirstChar { it.uppercase() } ?: "Sort") },
                    )
                    DropdownMenu(expanded = showSortMenu, onDismissRequest = { showSortMenu = false }) {
                        listOf("distance" to "Nearest", "name" to "Name", "relevance" to "Relevance")
                            .forEach { (value, label) ->
                                DropdownMenuItem(
                                    text = { Text(label) },
                                    onClick = {
                                        viewModel.setSort(value)
                                        showSortMenu = false
                                    },
                                )
                            }
                    }
                }
            }
        }
        item {
            Column(modifier = Modifier.padding(horizontal = 16.dp)) {
                Text("Radius: ${state.radiusKm.toInt()} km", style = MaterialTheme.typography.bodySmall)
                Slider(
                    value = state.radiusKm,
                    onValueChange = viewModel::setRadius,
                    valueRange = 1f..100f,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        onClick = {
                            permissionLauncher.launch(Manifest.permission.ACCESS_COARSE_LOCATION)
                        },
                    ) {
                        Text(if (state.usingLocation) "Update nearby" else "Use my location")
                    }
                    if (state.usingLocation) {
                        TextButton(onClick = { viewModel.setUsingLocation(false); viewModel.search() }) {
                            Text("Search all areas")
                        }
                    }
                }
                if (locationDenied) {
                    Text(
                        "Location permission was denied. Manual search still works — enter a town or venue name above.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
        }
        item {
            VenueMap(
                venues = state.venues,
                markers = state.markers,
                styleUrl = state.mapStyleUrl.ifBlank { mapStyleUrl },
                userLocation = state.locationLatitude?.let { latitude ->
                    state.locationLongitude?.let { longitude -> latitude to longitude }
                },
                onSelect = viewModel::openVenue,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(240.dp)
                    .padding(horizontal = 16.dp),
            )
        }
        state.error?.let { message ->
            item {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(message, color = MaterialTheme.colorScheme.error, modifier = Modifier.weight(1f))
                    TextButton(onClick = viewModel::clearNotice) { Text("Dismiss") }
                }
            }
        }
        state.notice?.let { message ->
            item {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(message, modifier = Modifier.weight(1f))
                    TextButton(onClick = viewModel::clearNotice) { Text("Dismiss") }
                }
            }
        }
        if (state.loading) {
            item {
                Box(modifier = Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
            }
        } else if (state.venues.isEmpty()) {
            item {
                Text(
                    "No venues matched. Try a wider radius or a different town.",
                    modifier = Modifier.padding(16.dp),
                )
            }
        }
        items(state.venues, key = { it.id }) { venue ->
            VenueRow(
                venue = venue,
                onOpen = { viewModel.openVenue(venue.id) },
                onFavourite = { viewModel.toggleFavourite(venue.id) },
            )
        }
    }

    state.selected?.let { detail ->
        ModalBottomSheet(onDismissRequest = viewModel::clearSelection) {
            VenueDetailContent(
                detail = detail,
                sharesFavourites = state.sharesFavourites,
                onFavourite = { viewModel.toggleFavourite(detail.id) },
                onSharingChange = viewModel::setFavouriteSharing,
                onClaim = { viewModel.showClaim(true) },
                onReport = { viewModel.showReport(true) },
                onAnnouncement = { viewModel.showAnnouncement(true) },
                onClose = viewModel::clearSelection,
            )
        }
    }

    if (state.showClaim && state.selected != null) {
        ClaimDialog(
            onDismiss = { viewModel.showClaim(false) },
            onSubmit = { evidence, relationship ->
                viewModel.claim(state.selected!!.id, evidence, relationship) {
                    viewModel.showClaim(false)
                }
            },
        )
    }
    if (state.showAnnouncement && state.selected != null) {
        AnnouncementDialog(
            onDismiss = { viewModel.showAnnouncement(false) },
            onSubmit = { title, body ->
                viewModel.announce(state.selected!!.id, title, body) {
                    viewModel.showAnnouncement(false)
                }
            },
        )
    }
    if (state.showReport && state.selected != null) {
        ReportDialog(
            onDismiss = { viewModel.showReport(false) },
            onSubmit = { reason, detail ->
                viewModel.report(state.selected!!.id, reason, detail) {
                    viewModel.showReport(false)
                }
            },
        )
    }
}

@Composable
private fun VenueRow(venue: VenueSummary, onOpen: () -> Unit, onFavourite: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .background(MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.shapes.medium)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(modifier = Modifier.weight(1f)) {
                Text(venue.name, style = MaterialTheme.typography.titleMedium)
                Text(
                    buildString {
                        append(VENUE_TYPES.firstOrNull { it.first == venue.venueType }?.second ?: venue.venueType)
                        if (venue.city.isNotBlank()) append(" · ${venue.city}")
                        venue.distanceBand?.let { append(" · ${it.replace('_', ' ')}") }
                    },
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            TextButton(onClick = onFavourite) {
                Text(if (venue.isFavourite) "★" else "☆")
            }
        }
        if (venue.verificationStatus == "verified") {
            Text("Verified venue", style = MaterialTheme.typography.labelSmall)
        }
        if (venue.activities.isNotEmpty()) {
            Text(
                venue.activities.take(4).joinToString(", ") { it.name },
                style = MaterialTheme.typography.bodySmall,
            )
        }
        TextButton(onClick = onOpen) { Text("View venue") }
    }
}

@Composable
private fun VenueDetailContent(
    detail: VenueDetail,
    sharesFavourites: Boolean,
    onFavourite: () -> Unit,
    onSharingChange: (Boolean) -> Unit,
    onClaim: () -> Unit,
    onReport: () -> Unit,
    onAnnouncement: () -> Unit,
    onClose: () -> Unit,
) {
    LazyColumn(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item {
            Text(detail.name, style = MaterialTheme.typography.headlineSmall)
            Text(detail.venueType.replace('_', ' '), style = MaterialTheme.typography.bodyMedium)
            if (detail.verificationStatus == "verified") Text("Verified venue")
        }
        item {
            Text(
                listOfNotNull(
                    detail.addressLine1,
                    detail.addressLine2,
                    detail.city.ifBlank { null },
                    detail.region,
                    detail.postalCode,
                    detail.countryCode,
                ).joinToString(", "),
            )
        }
        detail.description?.let { item { Text(it) } }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = onFavourite) {
                    Text(if (detail.isFavourite) "Remove favourite" else "Save favourite")
                }
                OutlinedButton(onClick = onClaim) { Text("Claim") }
                OutlinedButton(onClick = onReport) { Text("Report") }
                if (detail.viewerCanManage) {
                    OutlinedButton(onClick = onAnnouncement) { Text("Announcement") }
                }
            }
        }
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Share saved venues with matching", fontWeight = FontWeight.SemiBold)
                    Text(
                        "Off by default. Sharing lets a saved venue become a shared-venue matching reason; it never reveals a home address or live location.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                Switch(checked = sharesFavourites, onCheckedChange = onSharingChange)
            }
        }
        if (detail.activities.isNotEmpty()) {
            item { Text("Activities", fontWeight = FontWeight.SemiBold) }
            item { Text(detail.activities.joinToString(", ") { it.name }) }
        }
        if (detail.clubs.isNotEmpty()) {
            item { Text("Clubs", fontWeight = FontWeight.SemiBold) }
            items(detail.clubs, key = { it.id }) { club ->
                Text("${club.name} · ${club.memberCount} members")
            }
        }
        if (detail.trainers.isNotEmpty()) {
            item { Text("Trainers", fontWeight = FontWeight.SemiBold) }
            items(detail.trainers, key = { it.professionalName }) { trainer ->
                Text(
                    listOfNotNull(
                        trainer.professionalName.ifBlank { trainer.profile?.displayName },
                        trainer.specialities.joinToString(", ").ifBlank { null },
                    ).joinToString(" · "),
                )
            }
        }
        if (detail.upcomingEvents.isNotEmpty()) {
            item { Text("Upcoming activities", fontWeight = FontWeight.SemiBold) }
            items(detail.upcomingEvents, key = { it.id }) { event ->
                Text("${event.title} · ${event.startsAt}")
            }
        }
        item {
            Text(
                "Community: ${detail.community?.activeCheckinCount ?: 0} public check-ins · " +
                    "${detail.community?.recentPosts?.size ?: 0} recent posts",
                style = MaterialTheme.typography.bodySmall,
            )
        }
        val announcements = detail.announcements.ifEmpty {
            detail.community?.announcements.orEmpty()
        }
        if (announcements.isNotEmpty()) {
            item { Text("Announcements", fontWeight = FontWeight.SemiBold) }
            items(announcements, key = { it.id }) { announcement ->
                Column {
                    Text(announcement.title, fontWeight = FontWeight.SemiBold)
                    Text(announcement.body, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        detail.contactEmail?.let { item { Text("Contact: $it") } }
        detail.contactPhone?.let { item { Text("Phone: $it") } }
        detail.websiteUrl?.let { item { Text("Website: $it") } }
        item {
            Spacer(Modifier.height(16.dp))
            TextButton(onClick = onClose) { Text("Close") }
        }
    }
}

@Composable
private fun AnnouncementDialog(onDismiss: () -> Unit, onSubmit: (String, String) -> Unit) {
    var title by remember { mutableStateOf("") }
    var body by remember { mutableStateOf("") }
    androidx.compose.material3.AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Publish announcement") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Title") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = body,
                    onValueChange = { body = it },
                    label = { Text("Message") },
                    minLines = 3,
                )
            }
        },
        confirmButton = {
            TextButton(
                onClick = { onSubmit(title.trim(), body.trim()) },
                enabled = title.isNotBlank() && body.isNotBlank(),
            ) { Text("Publish") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun ClaimDialog(onDismiss: () -> Unit, onSubmit: (String, String) -> Unit) {
    var evidence by remember { mutableStateOf("") }
    var relationship by remember { mutableStateOf("") }
    androidx.compose.material3.AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Claim this venue") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Staff review ownership claims. Provide verifiable evidence, not private credentials.")
                OutlinedTextField(
                    value = relationship,
                    onValueChange = { relationship = it },
                    label = { Text("Your relationship to the venue") },
                )
                OutlinedTextField(
                    value = evidence,
                    onValueChange = { evidence = it },
                    label = { Text("Evidence (website, licence, contact)") },
                    minLines = 3,
                )
            }
        },
        confirmButton = { Button(onClick = { onSubmit(evidence, relationship) }) { Text("Submit") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun ReportDialog(onDismiss: () -> Unit, onSubmit: (String, String?) -> Unit) {
    var reason by remember { mutableStateOf("") }
    var detail by remember { mutableStateOf("") }
    androidx.compose.material3.AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Report incorrect information") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    label = { Text("Reason") },
                )
                OutlinedTextField(
                    value = detail,
                    onValueChange = { detail = it },
                    label = { Text("What is wrong?") },
                    minLines = 3,
                )
            }
        },
        confirmButton = { Button(onClick = { onSubmit(reason, detail.ifBlank { null }) }) { Text("Send") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun VenueMap(
    venues: List<VenueSummary>,
    markers: List<VenueMapMarker>,
    styleUrl: String,
    userLocation: Pair<Double, Double>?,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var mapView by remember { mutableStateOf<MapView?>(null) }
    var map by remember { mutableStateOf<MapLibreMap?>(null) }

    AndroidView(
        modifier = modifier,
        factory = {
            MapLibre.getInstance(context)
            MapView(context).also { view ->
                mapView = view
                view.onCreate(null)
                // Compose enters composition after the activity is already
                // started, so the lifecycle observer below will not receive the
                // initial ON_START/ON_RESUME events. Start the map once here.
                view.onStart()
                view.onResume()
                view.getMapAsync { created ->
                    map = created
                    created.setStyle(Style.Builder().fromUri(styleUrl)) { style ->
                        renderVenues(style, venues)
                        renderActivityMarkers(style, markers)
                        renderUserLocation(style, userLocation)
                    }
                    val first = venues.firstOrNull()
                    if (first != null) {
                        created.cameraPosition = CameraPosition.Builder()
                            .target(LatLng(first.latitude, first.longitude))
                            .zoom(12.0)
                            .build()
                    }
                    created.addOnMapClickListener { latLng ->
                        val screenPoint = created.projection.toScreenLocation(latLng)
                        val feature = created
                            .queryRenderedFeatures(screenPoint, VENUE_LAYER, EVENT_LAYER, CLUB_LAYER)
                            .firstOrNull()
                        val id = feature?.properties()?.get("venue_id")?.asString
                        if (id != null) {
                            onSelect(id)
                            true
                        } else {
                            false
                        }
                    }
                }
            }
        },
    )

    DisposableEffect(lifecycleOwner, mapView) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> mapView?.onStart()
                Lifecycle.Event.ON_RESUME -> mapView?.onResume()
                Lifecycle.Event.ON_PAUSE -> mapView?.onPause()
                Lifecycle.Event.ON_STOP -> mapView?.onStop()
                Lifecycle.Event.ON_DESTROY -> mapView?.onDestroy()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            mapView?.onPause()
            mapView?.onStop()
            mapView?.onDestroy()
        }
    }

    LaunchedEffect(map, styleUrl) {
        map?.setStyle(Style.Builder().fromUri(styleUrl)) { style ->
            renderVenues(style, venues)
            renderActivityMarkers(style, markers)
            renderUserLocation(style, userLocation)
        }
    }

    LaunchedEffect(map, venues, markers, userLocation) {
        map?.getStyle { style ->
            renderVenues(style, venues)
            renderActivityMarkers(style, markers)
            renderUserLocation(style, userLocation)
        }
        userLocation?.let { (latitude, longitude) ->
            map?.cameraPosition = CameraPosition.Builder()
                .target(LatLng(latitude, longitude))
                .zoom(13.0)
                .build()
        }
    }
}

private fun renderUserLocation(style: Style, location: Pair<Double, Double>?) {
    val features = location?.let { (latitude, longitude) ->
        listOf(Feature.fromGeometry(Point.fromLngLat(longitude, latitude)))
    } ?: emptyList()
    val collection = FeatureCollection.fromFeatures(features)
    val source = style.getSourceAs<GeoJsonSource>(LOCATION_SOURCE)
    if (source != null) {
        source.setGeoJson(collection)
        return
    }
    style.addSource(GeoJsonSource(LOCATION_SOURCE, collection))
    style.addLayer(
        CircleLayer(LOCATION_LAYER, LOCATION_SOURCE).withProperties(
            circleColor("#0A7CFF"),
            circleRadius(9f),
            circleStrokeColor("#FFFFFF"),
            circleStrokeWidth(3f),
        ),
    )
}

private fun renderActivityMarkers(style: Style, markers: List<VenueMapMarker>) {
    for ((kind, sourceId, layerId, colour) in listOf(
        listOf("event", EVENT_SOURCE, EVENT_LAYER, "#E4572E"),
        listOf("club", CLUB_SOURCE, CLUB_LAYER, "#5B8C3E"),
    )) {
        val features = markers.filter { it.kind == kind }.map { marker ->
            Feature.fromGeometry(Point.fromLngLat(marker.longitude, marker.latitude)).apply {
                addStringProperty("venue_id", marker.venueId)
                addStringProperty("name", marker.name)
            }
        }
        val collection = FeatureCollection.fromFeatures(features)
        val source = style.getSourceAs<GeoJsonSource>(sourceId)
        if (source != null) {
            source.setGeoJson(collection)
            continue
        }
        style.addSource(GeoJsonSource(sourceId, collection))
        style.addLayer(
            CircleLayer(layerId, sourceId).withProperties(
                circleColor(colour),
                circleRadius(6f),
                circleStrokeColor("#FFFFFF"),
                circleStrokeWidth(2f),
            ),
        )
    }
}

private fun renderVenues(style: Style, venues: List<VenueSummary>) {
    val features = venues.map { venue ->
        Feature.fromGeometry(Point.fromLngLat(venue.longitude, venue.latitude)).apply {
            addStringProperty("venue_id", venue.id)
            addStringProperty("name", venue.name)
        }
    }
    val collection = FeatureCollection.fromFeatures(features)
    val source = style.getSourceAs<GeoJsonSource>(VENUE_SOURCE)
    if (source != null) {
        source.setGeoJson(collection)
        return
    }
    style.addSource(GeoJsonSource(VENUE_SOURCE, collection))
    style.addLayer(
        CircleLayer(VENUE_LAYER, VENUE_SOURCE).withProperties(
            circleColor("#0A7CFF"),
            circleRadius(7f),
            circleStrokeColor("#FFFFFF"),
            circleStrokeWidth(2f),
        ),
    )
}

/**
 * A single foreground fix. There is no background service and no continuous
 * location request; denying the permission leaves manual search untouched.
 */
@SuppressLint("MissingPermission")
private fun currentLocation(context: Context, onResult: (Double, Double) -> Unit) {
    if (
        ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) !=
        PackageManager.PERMISSION_GRANTED
    ) {
        return
    }
    val manager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return
    val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
    val last = providers.mapNotNull { provider ->
        runCatching { manager.getLastKnownLocation(provider) }.getOrNull()
    }.maxByOrNull(Location::getTime)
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
