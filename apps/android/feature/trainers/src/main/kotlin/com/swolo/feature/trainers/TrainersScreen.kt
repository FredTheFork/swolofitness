package com.swolo.feature.trainers

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TrainersScreen(viewModel: TrainersViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsState()
    Scaffold(topBar = { TopAppBar(title = { Text("Trainers & coaching") }) }) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            Row(
                modifier = Modifier
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                TrainerTab.entries.forEach { tab ->
                    FilterChip(
                        selected = state.tab == tab,
                        onClick = { viewModel.setTab(tab) },
                        label = { Text(tab.label) },
                    )
                }
            }
            state.error?.let { Message(it, isError = true, onDismiss = viewModel::clearMessage) }
            state.notice?.let { Message(it, isError = false, onDismiss = viewModel::clearMessage) }
            if (state.loading && state.tab == TrainerTab.Discover) {
                CircularProgressIndicator(modifier = Modifier.padding(24.dp))
            }
            when (state.tab) {
                TrainerTab.Discover ->
                    if (state.selected != null) {
                        TrainerDetail(state, viewModel)
                    } else {
                        TrainerDiscovery(state, viewModel)
                    }
                TrainerTab.Professional -> ProfessionalTab(state, viewModel)
                TrainerTab.Bookings -> BookingsTab(state, viewModel)
                TrainerTab.Premium -> PremiumTab(state, viewModel)
            }
        }
    }
}

private val TrainerTab.label: String
    get() = when (this) {
        TrainerTab.Discover -> "Discover"
        TrainerTab.Professional -> "My business"
        TrainerTab.Bookings -> "Bookings"
        TrainerTab.Premium -> "Premium"
    }

@Composable
private fun Message(text: String, isError: Boolean, onDismiss: () -> Unit) {
    Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) {
        Text(
            text,
            color = if (isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
            style = MaterialTheme.typography.bodySmall,
        )
        TextButton(onClick = onDismiss) { Text("Dismiss") }
    }
}

@Composable
private fun TrainerDiscovery(state: TrainersUiState, viewModel: TrainersViewModel) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Column(modifier = Modifier.padding(horizontal = 16.dp)) {
                Text(
                    "Only professionals with a current, staff-verified application appear here. " +
                        "Qualifications shown as unverified are self-reported.",
                    style = MaterialTheme.typography.bodySmall,
                )
                OutlinedTextField(
                    value = state.query.q,
                    onValueChange = viewModel::setQuery,
                    label = { Text("Search name or speciality") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { viewModel.search() }, enabled = !state.loading) {
                        Text("Search")
                    }
                    OutlinedButton(
                        onClick = { viewModel.setBeginner(!state.query.beginnerFriendly) },
                    ) {
                        Text(if (state.query.beginnerFriendly) "Beginners ✓" else "Beginner suitable")
                    }
                }
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    state.activities.take(12).forEach { activity ->
                        FilterChip(
                            selected = state.query.activityNodeId == activity.id,
                            onClick = {
                                viewModel.setActivity(
                                    if (state.query.activityNodeId == activity.id) null else activity.id,
                                )
                                viewModel.search()
                            },
                            label = { Text(activity.name) },
                        )
                    }
                }
            }
        }
        items(state.trainers, key = { it.userId }) { trainer ->
            TrainerCard(trainer) { viewModel.openTrainer(trainer.username) }
        }
        if (state.trainers.isEmpty() && !state.loading) {
            item {
                Text(
                    "No verified trainers match these filters yet.",
                    modifier = Modifier.padding(16.dp),
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
        }
        if (state.trainerHasMore) {
            item {
                TextButton(
                    onClick = { viewModel.search(loadMore = true) },
                    modifier = Modifier.padding(16.dp),
                ) { Text("Load more") }
            }
        }
    }
}

@Composable
private fun TrainerCard(trainer: TrainerProfile, onOpen: () -> Unit) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    trainer.professionalName,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                )
                VerificationBadge(trainer)
            }
            trainer.headline?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
            val place = listOfNotNull(trainer.operatingCity, trainer.operatingCountryCode).joinToString(", ")
            if (place.isNotBlank()) Text(place, style = MaterialTheme.typography.bodySmall)
            Text(
                listOfNotNull(
                    trainer.experienceYears?.let { "$it years" },
                    trainer.reviews.count.takeIf { it > 0 }?.let { "${trainer.reviews.count} reviews" },
                ).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall,
            )
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                trainer.specialities.take(4).forEach { AssistChip(onClick = {}, label = { Text(it.name) }) }
            }
            TextButton(onClick = onOpen) { Text("View profile, sessions and prices") }
        }
    }
}

@Composable
private fun VerificationBadge(trainer: TrainerProfile) {
    val label = when {
        trainer.verified -> "Verified"
        trainer.verificationExpired -> "Verification expired"
        else -> "Unverified"
    }
    Text(
        label,
        color = if (trainer.verified) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
        style = MaterialTheme.typography.labelMedium,
    )
}

@Composable
private fun TrainerDetail(state: TrainersUiState, viewModel: TrainersViewModel) {
    val trainer = state.selected ?: return
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Column(
                modifier = Modifier.padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                TextButton(onClick = viewModel::closeTrainer) { Text("← Back to trainers") }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        trainer.professionalName,
                        style = MaterialTheme.typography.headlineSmall,
                    )
                    VerificationBadge(trainer)
                }
                trainer.headline?.let { Text(it, style = MaterialTheme.typography.titleSmall) }
                trainer.businessName?.let { Text(it, style = MaterialTheme.typography.titleSmall) }
                trainer.bio?.let { Text(it) }
                if (trainer.operatingAreas.isNotEmpty()) {
                    Text(
                        "Operating areas: ${trainer.operatingAreas.joinToString(", ")}",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                if (!trainer.verified) {
                    Text(
                        "This professional is not currently staff-verified. Booking is unavailable until verification is active.",
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                if (trainer.qualifications.isNotEmpty()) {
                    Text("Qualifications", style = MaterialTheme.typography.titleSmall)
                    trainer.qualifications.forEach { qualification ->
                        Text(
                            "${qualification.title} · ${qualification.issuer} · ${qualification.status}",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
            }
        }
        item {
            Text(
                "Services and prices",
                modifier = Modifier.padding(horizontal = 16.dp),
                style = MaterialTheme.typography.titleMedium,
            )
        }
        items(trainer.services, key = { it.id }) { service ->
            ServiceCard(
                service = service,
                selected = state.selectedServiceId == service.id,
                onSelect = { viewModel.selectService(service.id) },
            )
        }
        if (trainer.services.isEmpty()) {
            item { Text("No services published.", modifier = Modifier.padding(16.dp)) }
        }
        val selected = trainer.services.firstOrNull { it.id == state.selectedServiceId }
        if (selected != null && selected.kind == "one_to_one") {
            item {
                Column(
                    modifier = Modifier.padding(horizontal = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text("Available one-to-one slots", style = MaterialTheme.typography.titleMedium)
                    Text(
                        "Slots are computed from the trainer's published availability and existing bookings.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                    if (state.slots.isEmpty()) {
                        Text("No bookable slots in the next 14 days.", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            items(state.slots.take(30), key = { it.startsAt }) { slot ->
                Card(modifier = Modifier.padding(horizontal = 16.dp)) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(formatInstant(slot.startsAt), style = MaterialTheme.typography.bodyMedium)
                        Button(
                            onClick = { viewModel.bookSlot(slot) },
                            enabled = trainer.verified && state.busy == null,
                        ) { Text("Request") }
                    }
                }
            }
        }
        if (trainer.upcomingSessions.isNotEmpty()) {
            item {
                Text(
                    "Scheduled group sessions",
                    modifier = Modifier.padding(horizontal = 16.dp),
                    style = MaterialTheme.typography.titleMedium,
                )
            }
            items(trainer.upcomingSessions, key = { it.id }) { session ->
                Card(modifier = Modifier.padding(horizontal = 16.dp)) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(session.serviceTitle ?: "Session", fontWeight = FontWeight.SemiBold)
                        Text(formatInstant(session.startsAt))
                        Text(
                            "${session.spacesRemaining} of ${session.capacity} spaces left" +
                                (session.price?.let { " · ${it.label}" } ?: " · free"),
                            style = MaterialTheme.typography.bodySmall,
                        )
                        val service = trainer.services.firstOrNull { it.id == session.serviceId }
                        OutlinedButton(
                            onClick = { viewModel.bookSession(session.serviceId, session.id) },
                            enabled = trainer.verified && session.spacesRemaining > 0 && state.busy == null,
                        ) {
                            Text(if (session.spacesRemaining > 0) "Book class" else "Full")
                        }
                    }
                }
            }
        }
        if (state.reviews.isNotEmpty()) {
            item {
                Text(
                    "Reviews from completed bookings",
                    modifier = Modifier.padding(horizontal = 16.dp),
                    style = MaterialTheme.typography.titleMedium,
                )
            }
            items(state.reviews, key = { it.id }) { review ->
                Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp)) {
                    Text("${review.rating}/5", fontWeight = FontWeight.SemiBold)
                    review.body?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                }
            }
        }
    }
}

@Composable
private fun ServiceCard(service: TrainerService, selected: Boolean, onSelect: () -> Unit) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp),
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(service.title, fontWeight = FontWeight.SemiBold)
            Text(
                "${service.kind.replace('_', ' ')} · ${service.durationMinutes} min · " +
                    (service.price?.label ?: "Free"),
            )
            Text(
                listOfNotNull(
                    service.activity?.name,
                    if (service.beginnerFriendly) "Beginner suitable" else null,
                    "${service.capacity} participant${if (service.capacity == 1) "" else "s"}",
                ).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall,
            )
            TextButton(onClick = onSelect) {
                Text(if (selected) "Selected" else if (service.kind == "one_to_one") "Choose for booking" else "Details")
            }
        }
    }
}

@Composable
private fun ProfessionalTab(state: TrainersUiState, viewModel: TrainersViewModel) {
    if (state.mine == null) {
        ApplicationForm(state, viewModel)
        return
    }
    val profile = state.mine
    var showService by remember { mutableStateOf(false) }
    var showAvailability by remember { mutableStateOf(false) }
    var showSession by remember { mutableStateOf(false) }
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Column(
                modifier = Modifier.padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(profile.professionalName, style = MaterialTheme.typography.headlineSmall)
                VerificationBadge(profile)
                profile.statusReason?.let {
                    Text("Staff note: $it", style = MaterialTheme.typography.bodySmall)
                }
                Text(
                    "Verification is granted only after staff review. Suspended or expired profiles cannot take bookings.",
                    style = MaterialTheme.typography.bodySmall,
                )
                if (profile.status == "rejected") {
                    Text("Update your profile and re-submit for review.", color = MaterialTheme.colorScheme.error)
                }
            }
        }
        item {
            Row(
                modifier = Modifier.padding(horizontal = 16.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedButton(onClick = { showService = !showService }) { Text("Add service") }
                OutlinedButton(onClick = { showAvailability = !showAvailability }) { Text("Availability") }
                OutlinedButton(onClick = { showSession = !showSession }) { Text("Schedule") }
            }
        }
        if (showService) {
            item { ServiceForm(state, viewModel) { showService = false } }
        }
        if (showAvailability) {
            item { AvailabilityForm(viewModel) { showAvailability = false } }
        }
        if (showSession) {
            item { SessionForm(state, viewModel) { showSession = false } }
        }
        item {
            Text(
                "Your services",
                modifier = Modifier.padding(horizontal = 16.dp),
                style = MaterialTheme.typography.titleMedium,
            )
        }
        items(state.myServices, key = { it.id }) { service ->
            Card(modifier = Modifier.padding(horizontal = 16.dp)) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Text(service.title, fontWeight = FontWeight.SemiBold)
                    Text(
                        "${service.kind.replace('_', ' ')} · ${service.price?.label ?: "Free"} · ${service.durationMinutes} min",
                        style = MaterialTheme.typography.bodySmall,
                    )
                    if (service.isActive) {
                        TextButton(onClick = { viewModel.deactivateService(service.id) }) {
                            Text("Remove from discovery")
                        }
                    }
                }
            }
        }
        item {
            Text(
                "Upcoming sessions",
                modifier = Modifier.padding(horizontal = 16.dp),
                style = MaterialTheme.typography.titleMedium,
            )
        }
        items(state.mySessions, key = { it.id }) { session ->
            Column(modifier = Modifier.padding(horizontal = 16.dp)) {
                Text("${session.serviceTitle ?: "Session"} · ${formatInstant(session.startsAt)}")
                Text(
                    "${session.booked}/${session.capacity} booked",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
    }
}

@Composable
private fun ApplicationForm(state: TrainersUiState, viewModel: TrainersViewModel) {
    var name by remember { mutableStateOf("") }
    var headline by remember { mutableStateOf("") }
    var bio by remember { mutableStateOf("") }
    var experience by remember { mutableStateOf("1") }
    var country by remember { mutableStateOf("GB") }
    var city by remember { mutableStateOf("") }
    var businessName by remember { mutableStateOf("") }
    var businessEmail by remember { mutableStateOf("") }
    var businessPhone by remember { mutableStateOf("") }
    var operatingAreas by remember { mutableStateOf("") }
    var selectedActivities by remember { mutableStateOf(setOf<String>()) }
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        item {
            Column(
                modifier = Modifier.padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("Apply for professional status", style = MaterialTheme.typography.titleMedium)
                Text(
                    "Your public profile is created immediately as unverified. Staff review qualifications and " +
                        "insurance before it appears in discovery. Never enter a qualification you cannot evidence.",
                    style = MaterialTheme.typography.bodySmall,
                )
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Professional name") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = headline,
                    onValueChange = { headline = it },
                    label = { Text("Headline") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = bio,
                    onValueChange = { bio = it },
                    label = { Text("Professional biography") },
                    minLines = 3,
                )
                OutlinedTextField(
                    value = experience,
                    onValueChange = { experience = it.filter(Char::isDigit) },
                    label = { Text("Years of experience") },
                    singleLine = true,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = country,
                        onValueChange = { country = it.take(2).uppercase() },
                        label = { Text("Country") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedTextField(
                        value = city,
                        onValueChange = { city = it },
                        label = { Text("Operating city") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                }
                OutlinedTextField(
                    value = businessName,
                    onValueChange = { businessName = it },
                    label = { Text("Business or trading name (optional)") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = businessEmail,
                    onValueChange = { businessEmail = it },
                    label = { Text("Business email (private, optional)") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = businessPhone,
                    onValueChange = { businessPhone = it },
                    label = { Text("Business phone (private, optional)") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = operatingAreas,
                    onValueChange = { operatingAreas = it },
                    label = { Text("Operating areas, comma separated (optional)") },
                    singleLine = true,
                )
                Text("Specialities", style = MaterialTheme.typography.titleSmall)
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    state.activities.take(12).forEach { activity ->
                        FilterChip(
                            selected = activity.id in selectedActivities,
                            onClick = {
                                selectedActivities = if (activity.id in selectedActivities) {
                                    selectedActivities - activity.id
                                } else {
                                    selectedActivities + activity.id
                                }
                            },
                            label = { Text(activity.name) },
                        )
                    }
                }
                Button(
                    onClick = {
                        viewModel.apply(
                            name,
                            headline,
                            bio,
                            selectedActivities.toList(),
                            experience.toIntOrNull() ?: 0,
                            country,
                            city,
                            businessName,
                            businessEmail,
                            businessPhone,
                            operatingAreas,
                        )
                    },
                    enabled = state.busy == null && name.isNotBlank() && bio.isNotBlank() &&
                        selectedActivities.isNotEmpty() && country.length == 2,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(if (state.busy == "apply") "Submitting…" else "Submit application")
                }
            }
        }
    }
}

@Composable
private fun ServiceForm(
    state: TrainersUiState,
    viewModel: TrainersViewModel,
    onDone: () -> Unit,
) {
    var kind by remember { mutableStateOf("one_to_one") }
    var activityId by remember { mutableStateOf(state.activities.firstOrNull()?.id.orEmpty()) }
    var title by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var minutes by remember { mutableStateOf("60") }
    var capacity by remember { mutableStateOf("1") }
    var price by remember { mutableStateOf("") }
    Card(modifier = Modifier.padding(horizontal = 16.dp)) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text("New service", style = MaterialTheme.typography.titleSmall)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("one_to_one", "class", "workshop", "small_group", "large_group").forEach { option ->
                    FilterChip(
                        selected = kind == option,
                        onClick = {
                            kind = option
                            if (option != "one_to_one") capacity = "12"
                        },
                        label = { Text(option.replace('_', ' ')) },
                    )
                }
            }
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                state.activities.take(10).forEach { activity ->
                    FilterChip(
                        selected = activityId == activity.id,
                        onClick = { activityId = activity.id },
                        label = { Text(activity.name) },
                    )
                }
            }
            OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Title") })
            OutlinedTextField(
                value = description,
                onValueChange = { description = it },
                label = { Text("Description") },
                minLines = 2,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = minutes,
                    onValueChange = { minutes = it.filter(Char::isDigit) },
                    label = { Text("Minutes") },
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = capacity,
                    onValueChange = { capacity = it.filter(Char::isDigit) },
                    label = { Text("Capacity") },
                    modifier = Modifier.weight(1f),
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = price,
                    onValueChange = { price = it.filter { char -> char.isDigit() || char == '.' } },
                    label = { Text("Price (blank = free)") },
                    modifier = Modifier.weight(1f),
                )
                TextButton(onClick = onDone) { Text("Close") }
            }
            Button(
                onClick = {
                    viewModel.createService(
                        kind,
                        activityId,
                        title,
                        description,
                        minutes.toIntOrNull() ?: 60,
                        capacity.toIntOrNull() ?: 1,
                        price,
                        "GBP",
                    )
                    onDone()
                },
                enabled = viewModel.state.value.busy == null && title.isNotBlank() && activityId.isNotBlank(),
            ) { Text("Publish service") }
        }
    }
}

@Composable
private fun AvailabilityForm(viewModel: TrainersViewModel, onDone: () -> Unit) {
    var start by remember { mutableStateOf("09:00") }
    var end by remember { mutableStateOf("18:00") }
    Card(modifier = Modifier.padding(horizontal = 16.dp)) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text("Weekly availability", style = MaterialTheme.typography.titleSmall)
            Text(
                "Publishes the same local-time window every day in this device's timezone. " +
                    "Replace it below whenever your schedule changes.",
                style = MaterialTheme.typography.bodySmall,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = start,
                    onValueChange = { start = it },
                    label = { Text("Start HH:mm") },
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = end,
                    onValueChange = { end = it },
                    label = { Text("End HH:mm") },
                    modifier = Modifier.weight(1f),
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TextButton(onClick = onDone) { Text("Close") }
                Button(
                    onClick = {
                        viewModel.publishAvailability(start, end)
                        onDone()
                    },
                    enabled = viewModel.state.value.busy == null,
                ) { Text("Publish") }
            }
        }
    }
}

@Composable
private fun SessionForm(
    state: TrainersUiState,
    viewModel: TrainersViewModel,
    onDone: () -> Unit,
) {
    val bookable = state.myServices.filter { it.kind != "one_to_one" }
    val service = bookable.firstOrNull { it.kind == "class" } ?: bookable.firstOrNull()
    var date by remember { mutableStateOf(LocalDate.now().plusDays(1).toString()) }
    var time by remember { mutableStateOf("18:00") }
    var capacity by remember { mutableStateOf(service?.capacity?.toString() ?: "12") }
    Card(modifier = Modifier.padding(horizontal = 16.dp)) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text("Schedule a session", style = MaterialTheme.typography.titleSmall)
            if (bookable.isEmpty()) {
                Text("Publish a group or class service first.", style = MaterialTheme.typography.bodySmall)
            } else {
                Text(
                    "Session runs in ${ZoneId.systemDefault().id} and is stored and verified in UTC.",
                    style = MaterialTheme.typography.bodySmall,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = date,
                        onValueChange = { date = it },
                        label = { Text("Date YYYY-MM-DD") },
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedTextField(
                        value = time,
                        onValueChange = { time = it },
                        label = { Text("Time HH:mm") },
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedTextField(
                        value = capacity,
                        onValueChange = { capacity = it.filter(Char::isDigit) },
                        label = { Text("Seats") },
                        modifier = Modifier.weight(1f),
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TextButton(onClick = onDone) { Text("Close") }
                    Button(
                        onClick = {
                            viewModel.scheduleSession(
                                service?.id.orEmpty(),
                                date,
                                time,
                                capacity.toIntOrNull() ?: service?.capacity ?: 1,
                            )
                            onDone()
                        },
                        enabled = viewModel.state.value.busy == null && service != null,
                    ) { Text("Schedule") }
                }
            }
        }
    }
}

@Composable
private fun BookingsTab(state: TrainersUiState, viewModel: TrainersViewModel) {
    if (state.clientBookings.isEmpty() && state.trainerBookings.isEmpty()) {
        Text(
            "No bookings yet. Book a verified trainer's session or slot from Discover.",
            modifier = Modifier.padding(16.dp),
        )
        TextButton(onClick = viewModel::loadBookings) { Text("Refresh") }
        return
    }
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (state.trainerBookings.isNotEmpty()) {
            item {
                Text(
                    "People booking you",
                    modifier = Modifier.padding(horizontal = 16.dp),
                    style = MaterialTheme.typography.titleMedium,
                )
            }
            items(state.trainerBookings, key = { it.id }) { booking ->
                BookingCard(booking, isTrainer = true, viewModel = viewModel)
            }
        }
        if (state.clientBookings.isNotEmpty()) {
            item {
                Text(
                    "Your bookings",
                    modifier = Modifier.padding(horizontal = 16.dp),
                    style = MaterialTheme.typography.titleMedium,
                )
            }
            items(state.clientBookings, key = { it.id }) { booking ->
                BookingCard(booking, isTrainer = false, viewModel = viewModel)
            }
        }
    }
}

@Composable
private fun BookingCard(booking: TrainerBooking, isTrainer: Boolean, viewModel: TrainersViewModel) {
    Card(modifier = Modifier.padding(horizontal = 16.dp)) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                if (isTrainer) booking.client?.displayName ?: "Client" else booking.trainer?.displayName ?: "Trainer",
                fontWeight = FontWeight.SemiBold,
            )
            Text("${formatInstant(booking.startsAt)} · ${booking.status.replace('_', ' ')}")
            Text("${booking.serviceKind.replace('_', ' ')} · ${booking.price.label}", style = MaterialTheme.typography.bodySmall)
            booking.waitlistPosition?.let { Text("Waitlist position $it") }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (isTrainer && booking.status == "pending") {
                    Button(onClick = { viewModel.acceptBooking(booking.id) }, enabled = viewModel.state.value.busy == null) {
                        Text("Accept")
                    }
                    OutlinedButton(
                        onClick = { viewModel.declineBooking(booking.id) },
                        enabled = viewModel.state.value.busy == null,
                    ) { Text("Decline") }
                }
                if (listOf("pending", "confirmed", "waitlisted").contains(booking.status)) {
                    TextButton(
                        onClick = { viewModel.cancelBooking(booking.id) },
                        enabled = viewModel.state.value.busy == null,
                    ) { Text("Cancel") }
                }
                if (isTrainer && booking.status == "confirmed") {
                    TextButton(
                        onClick = { viewModel.markAttendance(booking.id, "completed") },
                        enabled = viewModel.state.value.busy == null,
                    ) { Text("Completed") }
                    TextButton(
                        onClick = { viewModel.markAttendance(booking.id, "no_show") },
                        enabled = viewModel.state.value.busy == null,
                    ) { Text("No-show") }
                }
                if (booking.sessionId == null && listOf("pending", "confirmed").contains(booking.status)) {
                    TextButton(
                        onClick = { viewModel.rescheduleBooking(booking) },
                        enabled = viewModel.state.value.busy == null,
                    ) { Text("Move +1 day") }
                }
                if (!isTrainer && booking.status == "completed") {
                    TextButton(
                        onClick = { viewModel.reviewBooking(booking.id, 5) },
                        enabled = viewModel.state.value.busy == null,
                    ) { Text("Leave 5★ review") }
                }
            }
        }
    }
}

@Composable
private fun PremiumTab(state: TrainersUiState, viewModel: TrainersViewModel) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Column(
                modifier = Modifier.padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text("Membership & earnings", style = MaterialTheme.typography.headlineSmall)
                Text(
                    "Entitlements are activated only after the server verifies a provider or store transaction. " +
                        "Store billing remains unavailable until the app-store approval and verification keys are configured.",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
        item {
            Card(modifier = Modifier.padding(horizontal = 16.dp)) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text("Subscription", style = MaterialTheme.typography.titleMedium)
                    val subscription = state.subscription.subscription
                    if (subscription == null) {
                        Text("No active paid subscription.", style = MaterialTheme.typography.bodyMedium)
                    } else {
                        Text("${subscription.productId} · ${subscription.state.replace('_', ' ')}")
                        subscription.currentPeriodEnd?.let { Text("Renews/ends ${formatInstant(it)}") }
                        OutlinedButton(onClick = viewModel::cancelSubscription) {
                            Text("Cancel at period end")
                        }
                    }
                    state.subscription.entitlements.forEach { entitlement ->
                        Text("${entitlement.key} · active", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
        item {
            Text(
                "Payouts",
                modifier = Modifier.padding(horizontal = 16.dp),
                style = MaterialTheme.typography.titleMedium,
            )
        }
        if (state.payouts.isEmpty()) {
            item {
                Text(
                    "No payout runs yet. Trainer payouts require an approved connected account; " +
                        "platform commission and net amounts are recorded server-side.",
                    modifier = Modifier.padding(horizontal = 16.dp),
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
        items(state.payouts, key = { it.id }) { payout ->
            Card(modifier = Modifier.padding(horizontal = 16.dp)) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text("${payout.periodStart} → ${payout.periodEnd} · ${payout.state}")
                    Text("Gross ${payout.gross.label} · commission ${payout.commission.label}")
                    Text("Net ${payout.net.label}", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

private fun formatInstant(value: String): String = runCatching {
    Instant.parse(value)
        .atZone(ZoneId.systemDefault())
        .format(DateTimeFormatter.ofPattern("EEE d MMM, HH:mm"))
}.getOrDefault(value)
