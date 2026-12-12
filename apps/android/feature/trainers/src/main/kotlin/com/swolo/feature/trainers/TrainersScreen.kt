package com.swolo.feature.trainers

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.swolo.core.ui.components.SwoloAvatar
import com.swolo.core.ui.components.SwoloBackground
import com.swolo.core.ui.components.SwoloCard
import com.swolo.core.ui.components.SwoloChip
import com.swolo.core.ui.components.SwoloEmpty
import com.swolo.core.ui.components.SwoloField
import com.swolo.core.ui.components.SwoloHeader
import com.swolo.core.ui.components.SwoloLoading
import com.swolo.core.ui.components.SwoloNotice
import com.swolo.core.ui.components.SwoloPillTabs
import com.swolo.core.ui.components.SwoloPrimaryButton
import com.swolo.core.ui.components.SwoloSecondaryButton
import com.swolo.core.ui.components.SwoloSectionHeader
import com.swolo.core.ui.components.SwoloStat
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloRadius
import com.swolo.core.ui.theme.SwoloSpacing
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

@Composable
fun TrainersScreen(viewModel: TrainersViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsState()
    SwoloBackground {
        Column(modifier = Modifier.fillMaxSize()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = SwoloSpacing.Screen)
                    .padding(top = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                SwoloHeader(title = "Trainers", eyebrow = "Coaching")
                SwoloPillTabs(
                    items = TrainerTab.entries.map { it.label },
                    selectedIndex = TrainerTab.entries.indexOf(state.tab),
                    onSelect = { index -> viewModel.setTab(TrainerTab.entries[index]) },
                )
            }
            state.error?.let { Message(it, isError = true, onDismiss = viewModel::clearMessage) }
            state.notice?.let { Message(it, isError = false, onDismiss = viewModel::clearMessage) }
            if (state.loading && state.tab == TrainerTab.Discover) {
                SwoloLoading()
            }
            Box(modifier = Modifier.weight(1f)) {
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
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = SwoloSpacing.Screen, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(modifier = Modifier.weight(1f)) {
            SwoloNotice(text = text, isError = isError)
        }
        PillAction(text = "Dismiss", onClick = onDismiss, primary = false)
    }
}

/** Compact pill action for controls that sit inside a card row. */
@Composable
private fun PillAction(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    primary: Boolean = true,
) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(SwoloRadius.Control))
            .background(if (primary) SwoloColors.Paper else Color.Transparent)
            .border(
                1.dp,
                if (primary) Color.Transparent else SwoloColors.HairlineStrong,
                RoundedCornerShape(SwoloRadius.Control),
            )
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 9.dp),
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelLarge,
            color = if (primary) {
                SwoloColors.TextInverse.copy(alpha = if (enabled) 1f else 0.45f)
            } else {
                SwoloColors.TextPrimary.copy(alpha = if (enabled) 1f else 0.45f)
            },
        )
    }
}

@Composable
private fun TrainerDiscovery(state: TrainersUiState, viewModel: TrainersViewModel) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(top = 12.dp, bottom = SwoloSpacing.BottomBarInset),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                Text(
                    text = "Only professionals with a current, staff-verified application appear here. " +
                        "Qualifications shown as unverified are self-reported.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextTertiary,
                )
                SwoloField(
                    value = state.query.q,
                    onValueChange = viewModel::setQuery,
                    label = "Search name or speciality",
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SwoloChip(
                        text = if (state.query.beginnerFriendly) "Beginners" else "Beginner suitable",
                        selected = state.query.beginnerFriendly,
                        onClick = { viewModel.setBeginner(!state.query.beginnerFriendly) },
                    )
                }
                SwoloPrimaryButton(
                    text = "Search",
                    onClick = { viewModel.search() },
                    enabled = !state.loading,
                    loading = state.loading,
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    state.activities.take(12).forEach { activity ->
                        SwoloChip(
                            text = activity.name,
                            selected = state.query.activityNodeId == activity.id,
                            onClick = {
                                viewModel.setActivity(
                                    if (state.query.activityNodeId == activity.id) null else activity.id,
                                )
                                viewModel.search()
                            },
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
                SwoloEmpty(
                    title = "No verified trainers yet",
                    message = "No verified trainers match these filters yet.",
                    modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                )
            }
        }
        if (state.trainerHasMore) {
            item {
                SwoloSecondaryButton(
                    text = "Load more",
                    onClick = { viewModel.search(loadMore = true) },
                    modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                )
            }
        }
    }
}

@Composable
private fun TrainerCard(trainer: TrainerProfile, onOpen: () -> Unit) {
    SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
        Row(verticalAlignment = Alignment.Top) {
            SwoloAvatar(initials = trainer.professionalName, size = 54.dp)
            Spacer(Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = trainer.professionalName,
                    style = MaterialTheme.typography.headlineSmall,
                    color = SwoloColors.TextPrimary,
                )
                trainer.headline?.let {
                    Text(
                        text = it,
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                }
                val place = listOfNotNull(trainer.operatingCity, trainer.operatingCountryCode)
                    .joinToString(", ")
                if (place.isNotBlank()) {
                    Text(
                        text = place,
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextTertiary,
                    )
                }
            }
            VerificationBadge(trainer)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(28.dp)) {
            SwoloStat(value = "${trainer.experienceYears ?: 0}", label = "Years")
            SwoloStat(value = "${trainer.reviews.count}", label = "Reviews")
        }
        if (trainer.specialities.isNotEmpty()) {
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                trainer.specialities.take(4).forEach { speciality ->
                    SwoloChip(
                        text = speciality.name,
                        selected = false,
                        onClick = {},
                    )
                }
            }
        }
        SwoloPrimaryButton(
            text = "View profile, sessions and prices",
            onClick = onOpen,
        )
    }
}

@Composable
private fun VerificationBadge(trainer: TrainerProfile) {
    val label = when {
        trainer.verified -> "Verified"
        trainer.verificationExpired -> "Expired"
        else -> "Unverified"
    }
    val tone = if (trainer.verified) SwoloColors.Accent else SwoloColors.Danger
    Row(
        modifier = Modifier
            .clip(CircleShape)
            .background(SwoloColors.Glass)
            .border(1.dp, SwoloColors.Hairline, CircleShape)
            .padding(horizontal = 10.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .width(6.dp)
                .height(6.dp)
                .clip(CircleShape)
                .background(tone),
        )
        Spacer(Modifier.width(6.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = tone,
        )
    }
}

@Composable
private fun TrainerDetail(state: TrainersUiState, viewModel: TrainersViewModel) {
    val trainer = state.selected ?: return
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(top = 12.dp, bottom = SwoloSpacing.BottomBarInset),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                SwoloChip(
                    text = "Back to trainers",
                    selected = false,
                    onClick = viewModel::closeTrainer,
                    icon = Icons.AutoMirrored.Filled.ArrowBack,
                )
                Row(verticalAlignment = Alignment.Top) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = trainer.professionalName,
                            style = MaterialTheme.typography.displaySmall,
                            color = SwoloColors.TextPrimary,
                        )
                    }
                    VerificationBadge(trainer)
                }
                trainer.headline?.let {
                    Text(
                        text = it,
                        style = MaterialTheme.typography.titleMedium,
                        color = SwoloColors.TextSecondary,
                    )
                }
                trainer.businessName?.let {
                    Text(
                        text = it,
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextTertiary,
                    )
                }
                trainer.bio?.let {
                    Text(
                        text = it,
                        style = MaterialTheme.typography.bodyMedium,
                        color = SwoloColors.TextSecondary,
                    )
                }
                if (trainer.operatingAreas.isNotEmpty()) {
                    Text(
                        text = "Operating areas: ${trainer.operatingAreas.joinToString(", ")}",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextTertiary,
                    )
                }
                if (!trainer.verified) {
                    SwoloNotice(
                        text = "This professional is not currently staff-verified. Booking is " +
                            "unavailable until verification is active.",
                        isError = true,
                    )
                }
            }
        }
        if (trainer.qualifications.isNotEmpty()) {
            item {
                SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                    SwoloSectionHeader("Qualifications")
                    trainer.qualifications.forEach { qualification ->
                        Text(
                            text = "${qualification.title} · ${qualification.issuer} · " +
                                qualification.status,
                            style = MaterialTheme.typography.bodySmall,
                            color = SwoloColors.TextSecondary,
                        )
                    }
                }
            }
        }
        item {
            SwoloSectionHeader(
                title = "Services and prices",
                modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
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
            item {
                SwoloEmpty(
                    title = "No services yet",
                    message = "No services published.",
                    modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                )
            }
        }
        val selected = trainer.services.firstOrNull { it.id == state.selectedServiceId }
        if (selected != null && selected.kind == "one_to_one") {
            item {
                SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                    SwoloSectionHeader("Available one-to-one slots")
                    Text(
                        text = "Slots are computed from the trainer's published availability and " +
                            "existing bookings.",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextTertiary,
                    )
                    if (state.slots.isEmpty()) {
                        Text(
                            text = "No bookable slots in the next 14 days.",
                            style = MaterialTheme.typography.bodySmall,
                            color = SwoloColors.TextSecondary,
                        )
                    }
                }
            }
            items(state.slots.take(30), key = { it.startsAt }) { slot ->
                SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = formatInstant(slot.startsAt),
                            style = MaterialTheme.typography.bodyMedium,
                            color = SwoloColors.TextPrimary,
                        )
                        PillAction(
                            text = "Request",
                            onClick = { viewModel.bookSlot(slot) },
                            enabled = trainer.verified && state.busy == null,
                        )
                    }
                }
            }
        }
        if (trainer.upcomingSessions.isNotEmpty()) {
            item {
                SwoloSectionHeader(
                    title = "Scheduled group sessions",
                    modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                )
            }
            items(trainer.upcomingSessions, key = { it.id }) { session ->
                SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                    Text(
                        text = session.serviceTitle ?: "Session",
                        style = MaterialTheme.typography.headlineSmall,
                        color = SwoloColors.TextPrimary,
                    )
                    Text(
                        text = formatInstant(session.startsAt),
                        style = MaterialTheme.typography.bodyMedium,
                        color = SwoloColors.TextSecondary,
                    )
                    Text(
                        text = "${session.spacesRemaining} of ${session.capacity} spaces left" +
                            (session.price?.let { " · ${it.label}" } ?: " · free"),
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextTertiary,
                    )
                    PillAction(
                        text = if (session.spacesRemaining > 0) "Book class" else "Full",
                        onClick = { viewModel.bookSession(session.serviceId, session.id) },
                        enabled = trainer.verified && session.spacesRemaining > 0 &&
                            state.busy == null,
                        primary = false,
                    )
                }
            }
        }
        if (state.reviews.isNotEmpty()) {
            item {
                SwoloSectionHeader(
                    title = "Reviews from completed bookings",
                    modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                )
            }
            items(state.reviews, key = { it.id }) { review ->
                SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                    Text(
                        text = "${review.rating}/5",
                        style = MaterialTheme.typography.headlineMedium,
                        color = SwoloColors.TextPrimary,
                    )
                    review.body?.let {
                        Text(
                            text = it,
                            style = MaterialTheme.typography.bodySmall,
                            color = SwoloColors.TextSecondary,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ServiceCard(service: TrainerService, selected: Boolean, onSelect: () -> Unit) {
    SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = service.title,
                style = MaterialTheme.typography.headlineSmall,
                color = SwoloColors.TextPrimary,
                modifier = Modifier.weight(1f),
            )
            if (selected) {
                SwoloChip(text = "Selected", selected = true, onClick = onSelect)
            }
        }
        Text(
            text = "${service.kind.replace('_', ' ')} · ${service.durationMinutes} min · " +
                (service.price?.label ?: "Free"),
            style = MaterialTheme.typography.bodyMedium,
            color = SwoloColors.TextSecondary,
        )
        Text(
            text = listOfNotNull(
                service.activity?.name,
                if (service.beginnerFriendly) "Beginner suitable" else null,
                "${service.capacity} participant${if (service.capacity == 1) "" else "s"}",
            ).joinToString(" · "),
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextTertiary,
        )
        if (!selected) {
            PillAction(
                text = if (service.kind == "one_to_one") "Choose for booking" else "Details",
                onClick = onSelect,
                primary = false,
            )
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
        contentPadding = PaddingValues(top = 12.dp, bottom = SwoloSpacing.BottomBarInset),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                Text(
                    text = profile.professionalName,
                    style = MaterialTheme.typography.displaySmall,
                    color = SwoloColors.TextPrimary,
                )
                VerificationBadge(profile)
                profile.statusReason?.let {
                    Text(
                        text = "Staff note: $it",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                }
                Text(
                    text = "Verification is granted only after staff review. Suspended or expired " +
                        "profiles cannot take bookings.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextTertiary,
                )
                if (profile.status == "rejected") {
                    SwoloNotice(
                        text = "Update your profile and re-submit for review.",
                        isError = true,
                    )
                }
            }
        }
        item {
            Row(
                modifier = Modifier
                    .padding(horizontal = SwoloSpacing.Screen)
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                SwoloChip(
                    text = "Add service",
                    selected = showService,
                    onClick = { showService = !showService },
                )
                SwoloChip(
                    text = "Availability",
                    selected = showAvailability,
                    onClick = { showAvailability = !showAvailability },
                )
                SwoloChip(
                    text = "Schedule",
                    selected = showSession,
                    onClick = { showSession = !showSession },
                )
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
            SwoloSectionHeader(
                title = "Your services",
                modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
            )
        }
        items(state.myServices, key = { it.id }) { service ->
            SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                Text(
                    text = service.title,
                    style = MaterialTheme.typography.headlineSmall,
                    color = SwoloColors.TextPrimary,
                )
                Text(
                    text = "${service.kind.replace('_', ' ')} · " +
                        "${service.price?.label ?: "Free"} · ${service.durationMinutes} min",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
                if (service.isActive) {
                    PillAction(
                        text = "Remove from discovery",
                        onClick = { viewModel.deactivateService(service.id) },
                        primary = false,
                    )
                }
            }
        }
        item {
            SwoloSectionHeader(
                title = "Upcoming sessions",
                modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
            )
        }
        items(state.mySessions, key = { it.id }) { session ->
            SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                Text(
                    text = "${session.serviceTitle ?: "Session"} · " +
                        formatInstant(session.startsAt),
                    style = MaterialTheme.typography.bodyMedium,
                    color = SwoloColors.TextPrimary,
                )
                Text(
                    text = "${session.booked}/${session.capacity} booked",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextTertiary,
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
        contentPadding = PaddingValues(top = 12.dp, bottom = SwoloSpacing.BottomBarInset),
    ) {
        item {
            SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                Text(
                    text = "Apply for professional status",
                    style = MaterialTheme.typography.displaySmall,
                    color = SwoloColors.TextPrimary,
                )
                Text(
                    text = "Your public profile is created immediately as unverified. Staff review " +
                        "qualifications and insurance before it appears in discovery. Never enter a " +
                        "qualification you cannot evidence.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextTertiary,
                )
                SwoloField(
                    value = name,
                    onValueChange = { name = it },
                    label = "Professional name",
                )
                SwoloField(
                    value = headline,
                    onValueChange = { headline = it },
                    label = "Headline",
                )
                SwoloField(
                    value = bio,
                    onValueChange = { bio = it },
                    label = "Professional biography",
                    singleLine = false,
                    minLines = 3,
                )
                SwoloField(
                    value = experience,
                    onValueChange = { experience = it.filter(Char::isDigit) },
                    label = "Years of experience",
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SwoloField(
                        value = country,
                        onValueChange = { country = it.take(2).uppercase() },
                        label = "Country",
                        modifier = Modifier.weight(1f),
                    )
                    SwoloField(
                        value = city,
                        onValueChange = { city = it },
                        label = "Operating city",
                        modifier = Modifier.weight(1f),
                    )
                }
                SwoloField(
                    value = businessName,
                    onValueChange = { businessName = it },
                    label = "Business or trading name (optional)",
                )
                SwoloField(
                    value = businessEmail,
                    onValueChange = { businessEmail = it },
                    label = "Business email (private, optional)",
                )
                SwoloField(
                    value = businessPhone,
                    onValueChange = { businessPhone = it },
                    label = "Business phone (private, optional)",
                )
                SwoloField(
                    value = operatingAreas,
                    onValueChange = { operatingAreas = it },
                    label = "Operating areas, comma separated (optional)",
                )
                Text(
                    text = "Specialities",
                    style = MaterialTheme.typography.headlineSmall,
                    color = SwoloColors.TextPrimary,
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    state.activities.take(12).forEach { activity ->
                        SwoloChip(
                            text = activity.name,
                            selected = activity.id in selectedActivities,
                            onClick = {
                                selectedActivities = if (activity.id in selectedActivities) {
                                    selectedActivities - activity.id
                                } else {
                                    selectedActivities + activity.id
                                }
                            },
                        )
                    }
                }
                SwoloPrimaryButton(
                    text = if (state.busy == "apply") "Submitting…" else "Submit application",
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
                    loading = state.busy == "apply",
                )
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
    SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
        Text(
            text = "New service",
            style = MaterialTheme.typography.headlineSmall,
            color = SwoloColors.TextPrimary,
        )
        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            listOf("one_to_one", "class", "workshop", "small_group", "large_group").forEach { option ->
                SwoloChip(
                    text = option.replace('_', ' '),
                    selected = kind == option,
                    onClick = {
                        kind = option
                        if (option != "one_to_one") capacity = "12"
                    },
                )
            }
        }
        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            state.activities.take(10).forEach { activity ->
                SwoloChip(
                    text = activity.name,
                    selected = activityId == activity.id,
                    onClick = { activityId = activity.id },
                )
            }
        }
        SwoloField(value = title, onValueChange = { title = it }, label = "Title")
        SwoloField(
            value = description,
            onValueChange = { description = it },
            label = "Description",
            singleLine = false,
            minLines = 2,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SwoloField(
                value = minutes,
                onValueChange = { minutes = it.filter(Char::isDigit) },
                label = "Minutes",
                modifier = Modifier.weight(1f),
            )
            SwoloField(
                value = capacity,
                onValueChange = { capacity = it.filter(Char::isDigit) },
                label = "Capacity",
                modifier = Modifier.weight(1f),
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SwoloField(
                value = price,
                onValueChange = { price = it.filter { char -> char.isDigit() || char == '.' } },
                label = "Price (blank = free)",
                modifier = Modifier.weight(1f),
            )
            PillAction(text = "Close", onClick = onDone, primary = false)
        }
        SwoloPrimaryButton(
            text = "Publish service",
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
            enabled = viewModel.state.value.busy == null && title.isNotBlank() &&
                activityId.isNotBlank(),
        )
    }
}

@Composable
private fun AvailabilityForm(viewModel: TrainersViewModel, onDone: () -> Unit) {
    var start by remember { mutableStateOf("09:00") }
    var end by remember { mutableStateOf("18:00") }
    SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
        Text(
            text = "Weekly availability",
            style = MaterialTheme.typography.headlineSmall,
            color = SwoloColors.TextPrimary,
        )
        Text(
            text = "Publishes the same local-time window every day in this device's timezone. " +
                "Replace it below whenever your schedule changes.",
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextTertiary,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SwoloField(
                value = start,
                onValueChange = { start = it },
                label = "Start HH:mm",
                modifier = Modifier.weight(1f),
            )
            SwoloField(
                value = end,
                onValueChange = { end = it },
                label = "End HH:mm",
                modifier = Modifier.weight(1f),
            )
        }
        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            PillAction(text = "Close", onClick = onDone, primary = false)
            SwoloPrimaryButton(
                text = "Publish",
                onClick = {
                    viewModel.publishAvailability(start, end)
                    onDone()
                },
                enabled = viewModel.state.value.busy == null,
                modifier = Modifier.weight(1f),
            )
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
    SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
        Text(
            text = "Schedule a session",
            style = MaterialTheme.typography.headlineSmall,
            color = SwoloColors.TextPrimary,
        )
        if (bookable.isEmpty()) {
            Text(
                text = "Publish a group or class service first.",
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextSecondary,
            )
        } else {
            Text(
                text = "Session runs in ${ZoneId.systemDefault().id} and is stored and verified " +
                    "in UTC.",
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextTertiary,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SwoloField(
                    value = date,
                    onValueChange = { date = it },
                    label = "Date YYYY-MM-DD",
                    modifier = Modifier.weight(1f),
                )
                SwoloField(
                    value = time,
                    onValueChange = { time = it },
                    label = "Time HH:mm",
                    modifier = Modifier.weight(1f),
                )
                SwoloField(
                    value = capacity,
                    onValueChange = { capacity = it.filter(Char::isDigit) },
                    label = "Seats",
                    modifier = Modifier.weight(1f),
                )
            }
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                PillAction(text = "Close", onClick = onDone, primary = false)
                SwoloPrimaryButton(
                    text = "Schedule",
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
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

@Composable
private fun BookingsTab(state: TrainersUiState, viewModel: TrainersViewModel) {
    if (state.clientBookings.isEmpty() && state.trainerBookings.isEmpty()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = SwoloSpacing.Screen),
        ) {
            SwoloEmpty(
                title = "No bookings yet",
                message = "Book a verified trainer's session or slot from Discover.",
            )
            SwoloSecondaryButton(text = "Refresh", onClick = viewModel::loadBookings)
        }
        return
    }
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(top = 12.dp, bottom = SwoloSpacing.BottomBarInset),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (state.trainerBookings.isNotEmpty()) {
            item {
                SwoloSectionHeader(
                    title = "People booking you",
                    modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                )
            }
            items(state.trainerBookings, key = { it.id }) { booking ->
                BookingCard(booking, isTrainer = true, viewModel = viewModel)
            }
        }
        if (state.clientBookings.isNotEmpty()) {
            item {
                SwoloSectionHeader(
                    title = "Your bookings",
                    modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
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
    SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
        Text(
            text = if (isTrainer) {
                booking.client?.displayName ?: "Client"
            } else {
                booking.trainer?.displayName ?: "Trainer"
            },
            style = MaterialTheme.typography.headlineSmall,
            color = SwoloColors.TextPrimary,
        )
        Text(
            text = "${formatInstant(booking.startsAt)} · ${booking.status.replace('_', ' ')}",
            style = MaterialTheme.typography.bodyMedium,
            color = SwoloColors.TextSecondary,
        )
        Text(
            text = "${booking.serviceKind.replace('_', ' ')} · ${booking.price.label}",
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextTertiary,
        )
        booking.waitlistPosition?.let {
            Text(
                text = "Waitlist position $it",
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextSecondary,
            )
        }
        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (isTrainer && booking.status == "pending") {
                PillAction(
                    text = "Accept",
                    onClick = { viewModel.acceptBooking(booking.id) },
                    enabled = viewModel.state.value.busy == null,
                )
                PillAction(
                    text = "Decline",
                    onClick = { viewModel.declineBooking(booking.id) },
                    enabled = viewModel.state.value.busy == null,
                    primary = false,
                )
            }
            if (listOf("pending", "confirmed", "waitlisted").contains(booking.status)) {
                PillAction(
                    text = "Cancel",
                    onClick = { viewModel.cancelBooking(booking.id) },
                    enabled = viewModel.state.value.busy == null,
                    primary = false,
                )
            }
            if (isTrainer && booking.status == "confirmed") {
                PillAction(
                    text = "Completed",
                    onClick = { viewModel.markAttendance(booking.id, "completed") },
                    enabled = viewModel.state.value.busy == null,
                    primary = false,
                )
                PillAction(
                    text = "No-show",
                    onClick = { viewModel.markAttendance(booking.id, "no_show") },
                    enabled = viewModel.state.value.busy == null,
                    primary = false,
                )
            }
            if (booking.sessionId == null &&
                listOf("pending", "confirmed").contains(booking.status)
            ) {
                PillAction(
                    text = "Move +1 day",
                    onClick = { viewModel.rescheduleBooking(booking) },
                    enabled = viewModel.state.value.busy == null,
                    primary = false,
                )
            }
            if (!isTrainer && booking.status == "completed") {
                PillAction(
                    text = "Leave 5★ review",
                    onClick = { viewModel.reviewBooking(booking.id, 5) },
                    enabled = viewModel.state.value.busy == null,
                    primary = false,
                )
            }
        }
    }
}

@Composable
private fun PremiumTab(state: TrainersUiState, viewModel: TrainersViewModel) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(top = 12.dp, bottom = SwoloSpacing.BottomBarInset),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                Text(
                    text = "Membership & earnings",
                    style = MaterialTheme.typography.displaySmall,
                    color = SwoloColors.TextPrimary,
                )
                Text(
                    text = "Entitlements are activated only after the server verifies a provider or " +
                        "store transaction. Store billing remains unavailable until the app-store " +
                        "approval and verification keys are configured.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextTertiary,
                )
            }
        }
        item {
            SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                SwoloSectionHeader("Subscription")
                val subscription = state.subscription.subscription
                if (subscription == null) {
                    Text(
                        text = "No active paid subscription.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = SwoloColors.TextSecondary,
                    )
                } else {
                    Text(
                        text = "${subscription.productId} · " +
                            subscription.state.replace('_', ' '),
                        style = MaterialTheme.typography.bodyMedium,
                        color = SwoloColors.TextPrimary,
                    )
                    subscription.currentPeriodEnd?.let {
                        Text(
                            text = "Renews/ends ${formatInstant(it)}",
                            style = MaterialTheme.typography.bodySmall,
                            color = SwoloColors.TextSecondary,
                        )
                    }
                    PillAction(
                        text = "Cancel at period end",
                        onClick = viewModel::cancelSubscription,
                        primary = false,
                    )
                }
                state.subscription.entitlements.forEach { entitlement ->
                    Text(
                        text = "${entitlement.key} · active",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextTertiary,
                    )
                }
            }
        }
        item {
            SwoloSectionHeader(
                title = "Payouts",
                modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
            )
        }
        if (state.payouts.isEmpty()) {
            item {
                SwoloEmpty(
                    title = "No payout runs yet",
                    message = "Trainer payouts require an approved connected account; platform " +
                        "commission and net amounts are recorded server-side.",
                    modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                )
            }
        }
        items(state.payouts, key = { it.id }) { payout ->
            SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                Text(
                    text = "${payout.periodStart} → ${payout.periodEnd} · ${payout.state}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = SwoloColors.TextPrimary,
                )
                Text(
                    text = "Gross ${payout.gross.label} · commission ${payout.commission.label}",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
                Text(
                    text = "Net ${payout.net.label}",
                    style = MaterialTheme.typography.headlineSmall,
                    color = SwoloColors.TextPrimary,
                )
            }
        }
    }
}

private fun formatInstant(value: String): String = runCatching {
    Instant.parse(value)
        .atZone(ZoneId.systemDefault())
        .format(DateTimeFormatter.ofPattern("EEE d MMM, HH:mm"))
}.getOrDefault(value)
