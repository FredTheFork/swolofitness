package com.swolo.feature.onboarding

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.swolo.core.ui.components.SwoloBackground
import com.swolo.core.ui.components.SwoloCard
import com.swolo.core.ui.components.SwoloChip
import com.swolo.core.ui.components.SwoloField
import com.swolo.core.ui.components.SwoloHeader
import com.swolo.core.ui.components.SwoloLoading
import com.swolo.core.ui.components.SwoloNotice
import com.swolo.core.ui.components.SwoloPrimaryButton
import com.swolo.core.ui.components.SwoloSecondaryButton
import com.swolo.core.ui.components.SwoloSectionHeader
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloSpacing

@Composable
fun OnboardingScreen(
    onComplete: () -> Unit,
    viewModel: OnboardingViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsState()
    SwoloBackground {
        if (ui.loading) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                SwoloLoading()
            }
            return@SwoloBackground
        }
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .imePadding()
                .padding(horizontal = SwoloSpacing.Screen)
                .padding(top = 24.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            SwoloHeader(title = "Set up your profile", eyebrow = "Welcome to SWOLO")
            Text(
                text = "Only a display name and username are required. Everything else can wait.",
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextSecondary,
            )

            AboutCard(ui, viewModel)
            LocationCard(ui, viewModel)
            FacilityCard(ui, viewModel)
            ActivitiesCard(ui, viewModel)
            PreferencesCard(ui, viewModel)

            ui.error?.let { SwoloNotice(text = it, isError = true) }

            SwoloPrimaryButton(
                text = if (ui.busy) "Saving…" else "Continue",
                onClick = { viewModel.submit(onComplete) },
                enabled = !ui.busy,
                loading = ui.busy,
            )
            TextButton(
                onClick = { viewModel.load() },
                enabled = !ui.busy,
                modifier = Modifier.align(Alignment.CenterHorizontally),
            ) {
                Text("Reload", color = SwoloColors.TextTertiary)
            }
        }
    }
}

@Composable
private fun AboutCard(ui: OnboardingUiState, viewModel: OnboardingViewModel) {
    SwoloCard {
        SwoloSectionHeader("About you")
        SwoloField(
            value = ui.displayName,
            onValueChange = { viewModel.update { state -> state.copy(displayName = it) } },
            label = "Display name",
        )
        SwoloField(
            value = ui.username,
            onValueChange = { viewModel.update { state -> state.copy(username = it.lowercase()) } },
            label = "Username",
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii),
        )
        Text(
            text = "3–30 lowercase letters, numbers or underscores.",
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextTertiary,
        )
        SwoloField(
            value = ui.bio,
            onValueChange = { viewModel.update { state -> state.copy(bio = it) } },
            label = "Bio (optional)",
            singleLine = false,
            minLines = 3,
        )
    }
}

@Composable
private fun LocationCard(ui: OnboardingUiState, viewModel: OnboardingViewModel) {
    SwoloCard {
        SwoloSectionHeader("Where you train")
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            SwoloField(
                value = ui.city,
                onValueChange = { viewModel.update { state -> state.copy(city = it) } },
                label = "City (optional)",
                modifier = Modifier.weight(1f),
            )
            SwoloField(
                value = ui.region,
                onValueChange = { viewModel.update { state -> state.copy(region = it) } },
                label = "Region",
                modifier = Modifier.weight(1f),
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            SwoloField(
                value = ui.countryCode,
                onValueChange = { viewModel.update { state -> state.copy(countryCode = it.uppercase()) } },
                label = "Country code (e.g. GB)",
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii),
                modifier = Modifier.weight(1f),
            )
            SwoloField(
                value = ui.timezone,
                onValueChange = { viewModel.update { state -> state.copy(timezone = it) } },
                label = "Timezone",
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun FacilityCard(ui: OnboardingUiState, viewModel: OnboardingViewModel) {
    SwoloCard {
        SwoloSectionHeader("Preferred facility")
        Text(
            text = "Optional. Search for a gym, studio or club you train at.",
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextTertiary,
        )
        Row(verticalAlignment = Alignment.CenterVertically) {
            SwoloField(
                value = ui.venueQuery,
                onValueChange = { viewModel.update { state -> state.copy(venueQuery = it) } },
                label = "Search facilities",
                modifier = Modifier.weight(1f),
            )
            Spacer(Modifier.width(8.dp))
            SwoloChip(text = "Search", selected = true, onClick = viewModel::searchVenues)
        }
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            ui.venueResults.forEach { venue ->
                SwoloChip(
                    text = listOfNotNull(venue.name, venue.city).joinToString(" · "),
                    selected = false,
                    onClick = { viewModel.selectVenue(venue) },
                )
            }
        }
        ui.selectedVenue?.let { venue ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = "Selected: ${venue.name}",
                    style = MaterialTheme.typography.titleMedium,
                    color = SwoloColors.Accent,
                    modifier = Modifier.weight(1f),
                )
                SwoloChip(
                    text = "Clear",
                    selected = false,
                    onClick = { viewModel.selectVenue(null) },
                )
            }
        }
    }
}

@Composable
private fun ActivitiesCard(ui: OnboardingUiState, viewModel: OnboardingViewModel) {
    SwoloCard {
        SwoloSectionHeader("What do you train?")
        Text(
            text = "Optional. Choose up to 20. You can change these any time.",
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextTertiary,
        )
        ui.activities.chunked(2).forEach { pair ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                pair.forEach { activity ->
                    val selected = activity.id in ui.selectedActivities
                    Box(modifier = Modifier.weight(1f)) {
                        SwoloChip(
                            text = activity.name,
                            selected = selected,
                            onClick = { viewModel.toggleActivity(activity.id) },
                        )
                    }
                }
                if (pair.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun PreferencesCard(ui: OnboardingUiState, viewModel: OnboardingViewModel) {
    SwoloCard {
        SwoloSectionHeader("Training preferences")
        Text(
            text = "Optional. These help matching and suggestions when those features ship.",
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextTertiary,
        )
        PreferenceChoice(
            "Intensity",
            listOf("low", "moderate", "high", "any"),
            ui.preferences.intensity,
        ) { value ->
            viewModel.update { it.copy(preferences = it.preferences.copy(intensity = value)) }
        }
        PreferenceMultiChoice(
            "Environment",
            listOf("gym", "outdoor", "studio", "home"),
            ui.preferences.environment,
        ) { value ->
            val next = ui.preferences.environment.toMutableSet()
            if (!next.add(value)) next.remove(value)
            viewModel.update {
                it.copy(preferences = it.preferences.copy(environment = next.toList()))
            }
        }
        PreferenceChoice(
            "Group size",
            listOf("one_to_one", "small_group", "large_group", "any"),
            ui.preferences.groupSizePreference,
        ) { value ->
            viewModel.update {
                it.copy(preferences = it.preferences.copy(groupSizePreference = value))
            }
        }
        PreferenceChoice(
            "Social intent",
            listOf("train_only", "socialise", "both"),
            ui.preferences.socialIntent,
        ) { value ->
            viewModel.update {
                it.copy(preferences = it.preferences.copy(socialIntent = value))
            }
        }
        PreferenceChoice(
            "Frequency",
            listOf("occasionally", "weekly", "several_times_week", "daily"),
            ui.preferences.frequency,
        ) { value ->
            viewModel.update { it.copy(preferences = it.preferences.copy(frequency = value)) }
        }
        PreferenceChoice(
            "Training partner",
            listOf("regular", "occasional", "both"),
            ui.preferences.partnerPreference,
        ) { value ->
            viewModel.update {
                it.copy(preferences = it.preferences.copy(partnerPreference = value))
            }
        }
        PreferenceChoice(
            "Community",
            listOf("clubs", "crews", "both", "none"),
            ui.preferences.communityPreference,
        ) { value ->
            viewModel.update {
                it.copy(preferences = it.preferences.copy(communityPreference = value))
            }
        }
    }
}

@Composable
private fun PreferenceChoice(
    label: String,
    options: List<String>,
    selected: String,
    onSelect: (String) -> Unit,
) {
    Text(
        text = label,
        style = MaterialTheme.typography.titleMedium,
        color = SwoloColors.TextPrimary,
    )
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        options.forEach { option ->
            SwoloChip(
                text = option.replace('_', ' '),
                selected = option == selected,
                onClick = { onSelect(option) },
            )
        }
    }
    Spacer(Modifier.height(2.dp))
}

@Composable
private fun PreferenceMultiChoice(
    label: String,
    options: List<String>,
    selected: List<String>,
    onToggle: (String) -> Unit,
) {
    Text(
        text = label,
        style = MaterialTheme.typography.titleMedium,
        color = SwoloColors.TextPrimary,
    )
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        options.forEach { option ->
            SwoloChip(
                text = option.replace('_', ' '),
                selected = option in selected,
                onClick = { onToggle(option) },
            )
        }
    }
    Spacer(Modifier.height(2.dp))
}

/** Kept for call sites that still reference the old helper. */
@Composable
private fun Field(
    label: String,
    value: String,
    keyboard: KeyboardType = KeyboardType.Text,
    singleLine: Boolean = true,
    onChange: (String) -> Unit,
) {
    SwoloField(
        value = value,
        onValueChange = onChange,
        label = label,
        singleLine = singleLine,
        minLines = if (singleLine) 1 else 3,
        keyboardOptions = KeyboardOptions(keyboardType = keyboard),
    )
}

/** Kept for call sites that still reference the old helper. */
@Composable
private fun SearchButton(onClick: () -> Unit) {
    SwoloSecondaryButton(text = "Search", onClick = onClick)
}
