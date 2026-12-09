package com.swolo.feature.profile

import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
fun ProfileScreen(viewModel: ProfileViewModel = hiltViewModel()) {
    val ui by viewModel.ui.collectAsState()
    val photoPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { uri: Uri? -> if (uri != null) viewModel.uploadAvatar(uri) }
    Surface(modifier = Modifier.fillMaxSize()) {
        if (ui.loading) {
            Column(
                modifier = Modifier.fillMaxSize(),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally,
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
                .padding(16.dp),
        ) {
            Text("Profile", style = MaterialTheme.typography.headlineMedium)
            Text("@${ui.username}", style = MaterialTheme.typography.bodyMedium)

            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                RemoteAvatar(ui.avatarUrl, Modifier.size(72.dp))
                Spacer(Modifier.size(16.dp))
                Button(
                    onClick = {
                        photoPicker.launch(
                            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
                        )
                    },
                    enabled = !ui.avatarBusy,
                ) {
                    Text(if (ui.avatarBusy) "Uploading…" else "Change profile photo")
                }
            }

            if (!ui.emailVerified) {
                Spacer(Modifier.height(8.dp))
                Card {
                    Text(
                        "Verify your email to unlock posting and messaging. Check your inbox " +
                            "for the link, or resend it from Settings.",
                        modifier = Modifier.padding(12.dp),
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }

            Spacer(Modifier.height(16.dp))
            OutlinedTextField(
                value = ui.username,
                onValueChange = { value ->
                    viewModel.update { it.copy(username = value.lowercase()) }
                },
                label = { Text("Username") },
                supportingText = { Text("3–30 lowercase letters, numbers or underscores") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii),
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(8.dp))
            Button(
                onClick = { viewModel.saveUsername() },
                enabled = !ui.saving && ui.username != ui.originalUsername,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Save username")
            }
            Spacer(Modifier.height(16.dp))
            OutlinedTextField(
                value = ui.displayName,
                onValueChange = { value -> viewModel.update { it.copy(displayName = value) } },
                label = { Text("Display name") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = ui.bio,
                onValueChange = { value -> viewModel.update { it.copy(bio = value) } },
                label = { Text("Bio") },
                minLines = 3,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = ui.city,
                onValueChange = { value -> viewModel.update { it.copy(city = value) } },
                label = { Text("City") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = ui.region,
                onValueChange = { value -> viewModel.update { it.copy(region = value) } },
                label = { Text("Region") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = ui.countryCode,
                onValueChange = { value ->
                    viewModel.update { it.copy(countryCode = value.uppercase()) }
                },
                label = { Text("Country code") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii),
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = ui.timezone,
                onValueChange = { value -> viewModel.update { it.copy(timezone = value) } },
                label = { Text("Timezone") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(12.dp))
            Button(
                onClick = { viewModel.save() },
                enabled = !ui.saving,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Save profile")
            }

            Spacer(Modifier.height(24.dp))
            Text("Activities", style = MaterialTheme.typography.titleLarge)
            Text(
                "Choose what you train; clear all to remove your interests.",
                style = MaterialTheme.typography.bodySmall,
            )
            Spacer(Modifier.height(8.dp))
            ui.activities.chunked(2).forEach { pair ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    pair.forEach { activity ->
                        FilterChip(
                            selected = activity.id in ui.selectedActivities,
                            onClick = { viewModel.toggleActivity(activity.id) },
                            label = { Text(activity.name) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                    if (pair.size == 1) Spacer(Modifier.weight(1f))
                }
            }
            Spacer(Modifier.height(8.dp))
            Button(
                onClick = { viewModel.saveActivities() },
                enabled = !ui.saving,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Save activities")
            }

            Spacer(Modifier.height(24.dp))
            Text("Activity", style = MaterialTheme.typography.titleLarge)
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Count("Clubs", ui.sections.clubs)
                Count("Crews", ui.sections.crews)
                Count("Connections", ui.sections.connections)
            }
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Count("Posts", ui.sections.posts)
                Count("Upcoming", ui.sections.upcomingActivities)
                Count("Completed", ui.sections.completedCommunityEvents)
            }

            Spacer(Modifier.height(24.dp))
            Text("Training preferences", style = MaterialTheme.typography.titleLarge)
            Text(
                "Used for matching and suggestions when those features ship.",
                style = MaterialTheme.typography.bodySmall,
            )
            Spacer(Modifier.height(12.dp))
            Choice(
                "Intensity",
                listOf("low", "moderate", "high", "any"),
                ui.preferences.intensity,
            ) { value ->
                viewModel.update {
                    it.copy(preferences = it.preferences.copy(intensity = value))
                }
            }
            MultiChoice(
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
            Choice(
                "Group size",
                listOf("one_to_one", "small_group", "large_group", "any"),
                ui.preferences.groupSizePreference,
            ) { value ->
                viewModel.update {
                    it.copy(preferences = it.preferences.copy(groupSizePreference = value))
                }
            }
            Choice(
                "Social intent",
                listOf("train_only", "socialise", "both"),
                ui.preferences.socialIntent,
            ) { value ->
                viewModel.update {
                    it.copy(preferences = it.preferences.copy(socialIntent = value))
                }
            }
            Choice(
                "Frequency",
                listOf("occasionally", "weekly", "several_times_week", "daily"),
                ui.preferences.frequency,
            ) { value ->
                viewModel.update {
                    it.copy(preferences = it.preferences.copy(frequency = value))
                }
            }
            Choice(
                "Training partner",
                listOf("regular", "occasional", "both"),
                ui.preferences.partnerPreference,
            ) { value ->
                viewModel.update {
                    it.copy(preferences = it.preferences.copy(partnerPreference = value))
                }
            }
            Choice(
                "Community",
                listOf("clubs", "crews", "both", "none"),
                ui.preferences.communityPreference,
            ) { value ->
                viewModel.update {
                    it.copy(preferences = it.preferences.copy(communityPreference = value))
                }
            }
            Spacer(Modifier.height(12.dp))
            Button(
                onClick = { viewModel.savePreferences() },
                enabled = !ui.saving,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Save training preferences")
            }

            Spacer(Modifier.height(28.dp))
            Text("Privacy", style = MaterialTheme.typography.titleLarge)
            Text(
                "These choices are saved to your account. Features that use them enforce " +
                    "them as they ship.",
                style = MaterialTheme.typography.bodySmall,
            )
            Spacer(Modifier.height(12.dp))

            Choice(
                "Who can see your profile",
                listOf("public", "followers", "connections", "private"),
                ui.privacy.profileVisibility,
            ) { value ->
                viewModel.update { it.copy(privacy = it.privacy.copy(profileVisibility = value)) }
            }
            Toggle(
                "Appear in discovery",
                ui.privacy.discoverable,
            ) { value ->
                viewModel.update { it.copy(privacy = it.privacy.copy(discoverable = value)) }
            }
            Toggle(
                "Approve new followers",
                ui.privacy.followerApprovalRequired,
            ) { value ->
                viewModel.update {
                    it.copy(privacy = it.privacy.copy(followerApprovalRequired = value))
                }
            }
            Choice(
                "Who can message you",
                listOf("nobody", "connections", "followers", "everyone"),
                ui.privacy.messagingPolicy,
            ) { value ->
                viewModel.update { it.copy(privacy = it.privacy.copy(messagingPolicy = value)) }
            }
            Choice(
                "Who can see your training availability",
                listOf("nobody", "connections", "followers", "public"),
                ui.privacy.availabilityVisibility,
            ) { value ->
                viewModel.update {
                    it.copy(privacy = it.privacy.copy(availabilityVisibility = value))
                }
            }
            Choice(
                "Who can see venue check-ins",
                listOf("private", "connections", "followers", "public"),
                ui.privacy.checkinVisibility,
            ) { value ->
                viewModel.update {
                    it.copy(privacy = it.privacy.copy(checkinVisibility = value))
                }
            }
            Choice(
                "Who can see when you are online",
                listOf("nobody", "connections", "followers"),
                ui.privacy.presenceVisibility,
            ) { value ->
                viewModel.update {
                    it.copy(privacy = it.privacy.copy(presenceVisibility = value))
                }
            }
            Toggle(
                "Exclude me from matching recommendations",
                ui.privacy.matchingOptOut,
            ) { value ->
                viewModel.update { it.copy(privacy = it.privacy.copy(matchingOptOut = value)) }
            }
            Toggle(
                "Learn my training routine",
                ui.privacy.routineLearningEnabled,
            ) { value ->
                viewModel.update {
                    it.copy(privacy = it.privacy.copy(routineLearningEnabled = value))
                }
            }
            Spacer(Modifier.height(12.dp))
            Button(
                onClick = { viewModel.savePrivacy() },
                enabled = !ui.saving,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Save privacy")
            }

            ui.error?.let {
                Spacer(Modifier.height(12.dp))
                Text(it, color = MaterialTheme.colorScheme.error)
            }
            ui.notice?.let {
                Spacer(Modifier.height(12.dp))
                Text(it, color = MaterialTheme.colorScheme.primary)
            }
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun Choice(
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
    Spacer(Modifier.height(10.dp))
}

@Composable
private fun MultiChoice(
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
    Spacer(Modifier.height(10.dp))
}

@Composable
private fun Toggle(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(label, modifier = Modifier.weight(1f))
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

@Composable
private fun RemoteAvatar(url: String?, modifier: Modifier = Modifier) {
    var bitmap by remember(url) { mutableStateOf<android.graphics.Bitmap?>(null) }
    LaunchedEffect(url) {
        bitmap = url?.let { source ->
            withContext(Dispatchers.IO) {
                runCatching { URL(source).openStream().use(BitmapFactory::decodeStream) }.getOrNull()
            }
        }
    }
    val image = bitmap
    if (image != null) {
        Image(
            bitmap = image.asImageBitmap(),
            contentDescription = "Profile photo",
            contentScale = ContentScale.Crop,
            modifier = modifier.clip(CircleShape),
        )
    } else {
        Surface(modifier = modifier.clip(CircleShape), color = MaterialTheme.colorScheme.surfaceVariant) {}
    }
}

@Composable
private fun Count(label: String, value: Int) {
    Card {
        Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp)) {
            Text("$value", style = MaterialTheme.typography.titleLarge)
            Text(label, style = MaterialTheme.typography.bodySmall)
        }
    }
}
