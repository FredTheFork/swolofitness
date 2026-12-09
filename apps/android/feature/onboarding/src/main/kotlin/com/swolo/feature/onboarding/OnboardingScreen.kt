package com.swolo.feature.onboarding

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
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
import androidx.compose.foundation.text.KeyboardOptions

@Composable
fun OnboardingScreen(
    onComplete: () -> Unit,
    viewModel: OnboardingViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsState()
    Surface(modifier = Modifier.fillMaxSize()) {
        if (ui.loading) {
            Column(
                modifier = Modifier.fillMaxSize(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                CircularProgressIndicator()
            }
            return@Surface
        }
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .imePadding()
                .padding(24.dp),
        ) {
            Text("Set up your profile", style = MaterialTheme.typography.headlineMedium)
            Spacer(Modifier.height(4.dp))
            Text(
                "Only a display name and username are required. Everything else can wait.",
                style = MaterialTheme.typography.bodyMedium,
            )
            Spacer(Modifier.height(20.dp))

            Field("Display name", ui.displayName) {
                viewModel.update { state -> state.copy(displayName = it) }
            }
            Spacer(Modifier.height(12.dp))
            Field("Username", ui.username, keyboard = KeyboardType.Ascii) {
                viewModel.update { state -> state.copy(username = it.lowercase()) }
            }
            Text(
                "3–30 lowercase letters, numbers or underscores.",
                style = MaterialTheme.typography.bodySmall,
            )
            Spacer(Modifier.height(12.dp))
            Field("Bio (optional)", ui.bio, singleLine = false) {
                viewModel.update { state -> state.copy(bio = it) }
            }
            Spacer(Modifier.height(12.dp))
            Field("City (optional)", ui.city) {
                viewModel.update { state -> state.copy(city = it) }
            }
            Spacer(Modifier.height(12.dp))
            Field("Region (optional)", ui.region) {
                viewModel.update { state -> state.copy(region = it) }
            }
            Spacer(Modifier.height(12.dp))
            Field("Country code (optional, e.g. GB)", ui.countryCode, keyboard = KeyboardType.Ascii) {
                viewModel.update { state -> state.copy(countryCode = it.uppercase()) }
            }
            Spacer(Modifier.height(12.dp))
            Field("Timezone", ui.timezone) {
                viewModel.update { state -> state.copy(timezone = it) }
            }

            Spacer(Modifier.height(24.dp))
            Text("Preferred facility", style = MaterialTheme.typography.titleMedium)
            Text(
                "Optional. Search for a gym, studio or club you train at.",
                style = MaterialTheme.typography.bodySmall,
            )
            Field("Search facilities", ui.venueQuery) {
                viewModel.update { state -> state.copy(venueQuery = it) }
            }
            Button(onClick = viewModel::searchVenues) { Text("Search") }
            ui.venueResults.forEach { venue ->
                TextButton(onClick = { viewModel.selectVenue(venue) }) {
                    Text(listOfNotNull(venue.name, venue.city).joinToString(" · "))
                }
            }
            ui.selectedVenue?.let { venue ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Selected: ${venue.name}", modifier = Modifier.weight(1f))
                    TextButton(onClick = { viewModel.selectVenue(null) }) { Text("Clear") }
                }
            }

            Spacer(Modifier.height(24.dp))
            Text("What do you train?", style = MaterialTheme.typography.titleMedium)
            Text(
                "Optional. Choose up to 20. You can change these any time.",
                style = MaterialTheme.typography.bodySmall,
            )
            Spacer(Modifier.height(8.dp))
            ui.activities.chunked(2).forEach { pair ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    pair.forEach { activity ->
                        val selected = activity.id in ui.selectedActivities
                        FilterChip(
                            selected = selected,
                            onClick = { viewModel.toggleActivity(activity.id) },
                            label = { Text(activity.name) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                    if (pair.size == 1) Spacer(Modifier.weight(1f))
                }
            }

            Spacer(Modifier.height(24.dp))
            Text("Training preferences", style = MaterialTheme.typography.titleMedium)
            Text(
                "Optional. These help matching and suggestions when those features ship.",
                style = MaterialTheme.typography.bodySmall,
            )
            Spacer(Modifier.height(8.dp))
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

            Spacer(Modifier.height(24.dp))
            ui.error?.let {
                Text(
                    it,
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodyMedium,
                )
                Spacer(Modifier.height(8.dp))
            }
            Button(
                onClick = { viewModel.submit(onComplete) },
                enabled = !ui.busy,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (ui.busy) "Saving…" else "Continue")
            }
            TextButton(onClick = { viewModel.load() }, enabled = !ui.busy) {
                Text("Reload")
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
    Text(label, style = MaterialTheme.typography.titleSmall)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        options.forEach { option ->
            FilterChip(
                selected = option == selected,
                onClick = { onSelect(option) },
                label = { Text(option.replace('_', ' ')) },
            )
        }
    }
    Spacer(Modifier.height(8.dp))
}

@Composable
private fun PreferenceMultiChoice(
    label: String,
    options: List<String>,
    selected: List<String>,
    onToggle: (String) -> Unit,
) {
    Text(label, style = MaterialTheme.typography.titleSmall)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        options.forEach { option ->
            FilterChip(
                selected = option in selected,
                onClick = { onToggle(option) },
                label = { Text(option.replace('_', ' ')) },
            )
        }
    }
    Spacer(Modifier.height(8.dp))
}

@Composable
private fun Field(
    label: String,
    value: String,
    keyboard: KeyboardType = KeyboardType.Text,
    singleLine: Boolean = true,
    onChange: (String) -> Unit,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label) },
        singleLine = singleLine,
        keyboardOptions = KeyboardOptions(keyboardType = keyboard),
        modifier = Modifier.fillMaxWidth(),
    )
}
