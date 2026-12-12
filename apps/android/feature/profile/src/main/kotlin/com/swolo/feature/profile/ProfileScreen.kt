package com.swolo.feature.profile

import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import com.swolo.core.ui.components.SwoloBackground
import com.swolo.core.ui.components.SwoloCard
import com.swolo.core.ui.components.SwoloChip
import com.swolo.core.ui.components.SwoloField
import com.swolo.core.ui.components.SwoloHeader
import com.swolo.core.ui.components.SwoloIconButton
import com.swolo.core.ui.components.SwoloDivider
import com.swolo.core.ui.components.SwoloListRow
import com.swolo.core.ui.components.SwoloLoading
import com.swolo.core.ui.components.SwoloNotice
import com.swolo.core.ui.components.SwoloPosterTile
import com.swolo.core.ui.components.SwoloPosterTone
import com.swolo.core.ui.components.SwoloPrimaryButton
import com.swolo.core.ui.components.SwoloSectionHeader
import com.swolo.core.ui.components.SwoloSecondaryButton
import com.swolo.core.ui.components.SwoloStat
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloDisplayStyle
import com.swolo.core.ui.theme.SwoloMetaStyle
import com.swolo.core.ui.theme.SwoloRadius
import com.swolo.core.ui.theme.SwoloSpacing
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
fun ProfileScreen(
    onOpenAccount: () -> Unit = {},
    onOpenCheckIns: () -> Unit = {},
    onOpenAlerts: () -> Unit = {},
    onOpenSafety: () -> Unit = {},
    viewModel: ProfileViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsState()
    val photoPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { uri: Uri? -> if (uri != null) viewModel.uploadAvatar(uri) }

    SwoloBackground {
        if (ui.loading) {
            SwoloLoading(modifier = Modifier.fillMaxSize())
            return@SwoloBackground
        }
        Column(
            modifier = Modifier
                .fillMaxSize()
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(bottom = SwoloSpacing.BottomBarInset),
        ) {
            // The reference opens on the profile itself: handle bar, portrait, counts.
            ProfileHeader(
                ui = ui,
                onPickPhoto = {
                    photoPicker.launch(
                        PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
                    )
                },
                onOpenAccount = onOpenAccount,
                onOpenCheckIns = onOpenCheckIns,
                onOpenAlerts = onOpenAlerts,
                onOpenSafety = onOpenSafety,
            )
            Column(
                modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                SwoloCard {
                    SwoloSectionHeader("Identity")
                    SwoloField(
                        value = ui.username,
                        onValueChange = { value ->
                            viewModel.update { it.copy(username = value.lowercase()) }
                        },
                        label = "Username",
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii),
                        supportingText = "3–30 lowercase letters, numbers or underscores",
                    )
                    SwoloSecondaryButton(
                        text = "Save username",
                        onClick = { viewModel.saveUsername() },
                        enabled = !ui.saving && ui.username != ui.originalUsername,
                    )
                    SwoloField(
                        value = ui.displayName,
                        onValueChange = { value ->
                            viewModel.update { it.copy(displayName = value) }
                        },
                        label = "Display name",
                    )
                    SwoloField(
                        value = ui.bio,
                        onValueChange = { value -> viewModel.update { it.copy(bio = value) } },
                        label = "Bio",
                        singleLine = false,
                        minLines = 3,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SwoloField(
                            value = ui.city,
                            onValueChange = { value -> viewModel.update { it.copy(city = value) } },
                            label = "City",
                            modifier = Modifier.weight(1f),
                        )
                        SwoloField(
                            value = ui.region,
                            onValueChange = { value ->
                                viewModel.update { it.copy(region = value) }
                            },
                            label = "Region",
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SwoloField(
                            value = ui.countryCode,
                            onValueChange = { value ->
                                viewModel.update { it.copy(countryCode = value.uppercase()) }
                            },
                            label = "Country code",
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii),
                            modifier = Modifier.weight(1f),
                        )
                        SwoloField(
                            value = ui.timezone,
                            onValueChange = { value ->
                                viewModel.update { it.copy(timezone = value) }
                            },
                            label = "Timezone",
                            modifier = Modifier.weight(1f),
                        )
                    }
                    SwoloPrimaryButton(
                        text = "Save profile",
                        onClick = { viewModel.save() },
                        enabled = !ui.saving,
                        loading = ui.saving,
                    )
                }

                SwoloCard {
                    SwoloSectionHeader("What you train")
                    Text(
                        text = "Choose what you train; clear all to remove your interests.",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextTertiary,
                    )
                    ui.activities.chunked(2).forEach { pair ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            pair.forEach { activity ->
                                SwoloChip(
                                    text = activity.name,
                                    selected = activity.id in ui.selectedActivities,
                                    onClick = { viewModel.toggleActivity(activity.id) },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                            if (pair.size == 1) Spacer(Modifier.weight(1f))
                        }
                    }
                    SwoloSecondaryButton(
                        text = "Save activities",
                        onClick = { viewModel.saveActivities() },
                        enabled = !ui.saving,
                    )
                }

                SwoloCard {
                    SwoloSectionHeader("Training preferences")
                    Text(
                        text = "Used for matching and suggestions when those features ship.",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextTertiary,
                    )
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
                    SwoloPrimaryButton(
                        text = "Save training preferences",
                        onClick = { viewModel.savePreferences() },
                        enabled = !ui.saving,
                        loading = ui.saving,
                    )
                }

                SwoloCard {
                    SwoloSectionHeader("Privacy")
                    Text(
                        text = "These choices are saved to your account. Features that use " +
                            "them enforce them as they ship.",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextTertiary,
                    )
                    Choice(
                        "Who can see your profile",
                        listOf("public", "followers", "connections", "private"),
                        ui.privacy.profileVisibility,
                    ) { value ->
                        viewModel.update {
                            it.copy(privacy = it.privacy.copy(profileVisibility = value))
                        }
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
                        viewModel.update {
                            it.copy(privacy = it.privacy.copy(messagingPolicy = value))
                        }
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
                        viewModel.update {
                            it.copy(privacy = it.privacy.copy(matchingOptOut = value))
                        }
                    }
                    Toggle(
                        "Learn my training routine",
                        ui.privacy.routineLearningEnabled,
                    ) { value ->
                        viewModel.update {
                            it.copy(privacy = it.privacy.copy(routineLearningEnabled = value))
                        }
                    }
                    SwoloPrimaryButton(
                        text = "Save privacy",
                        onClick = { viewModel.savePrivacy() },
                        enabled = !ui.saving,
                        loading = ui.saving,
                    )
                }

                ui.error?.let { message -> SwoloNotice(text = message, isError = true) }
                ui.notice?.let { message -> SwoloNotice(text = message) }
            }
            Spacer(Modifier.height(16.dp))
        }
    }
}

/**
 * The reference profile: handle bar, ringed portrait, counts, serif name,
 * actions and index highlights. Every control opens a real screen or the system
 * photo picker.
 */
@Composable
private fun ProfileHeader(
    ui: ProfileUiState,
    onPickPhoto: () -> Unit,
    onOpenAccount: () -> Unit,
    onOpenCheckIns: () -> Unit,
    onOpenAlerts: () -> Unit,
    onOpenSafety: () -> Unit,
) {
    val title = ui.displayName.ifBlank { "@${ui.originalUsername}" }
    val initials = (ui.displayName.ifBlank { ui.originalUsername })
        .split(' ', '_', '.', '-')
        .filter { it.isNotBlank() }
        .take(2)
        .joinToString("") { part -> part.first().uppercase() }
    val selectedNames = ui.activities
        .filter { activity -> activity.id in ui.selectedActivities }
        .map { activity -> activity.name }
        .take(6)
    val needsProfile = ui.avatarUrl == null && ui.displayName.isBlank()
    val location = listOf(ui.city, ui.region, ui.countryCode.uppercase())
        .map { it.trim() }
        .filter { it.isNotEmpty() }
        .joinToString(" · ")
        .ifBlank { "SWOLO member" }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = SwoloSpacing.Screen)
            .padding(top = 8.dp, bottom = 4.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = "@${ui.originalUsername}",
                style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold),
                color = SwoloColors.TextPrimary,
            )
            Spacer(Modifier.weight(1f))
            SwoloIconButton(
                icon = Icons.Filled.Settings,
                contentDescription = "Account and settings",
                onClick = onOpenAccount,
            )
        }

        ProfileAvatar(url = ui.avatarUrl, initials = initials, onPickPhoto = onPickPhoto)

        Row(modifier = Modifier.fillMaxWidth()) {
            SwoloStat(compact(ui.sections.connections), "Connections", Modifier.weight(1f))
            SwoloStat(compact(ui.sections.clubs), "Clubs", Modifier.weight(1f))
            SwoloStat(compact(ui.sections.crews), "Crews", Modifier.weight(1f))
        }

        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                text = title,
                style = SwoloDisplayStyle.copy(fontSize = 30.sp, lineHeight = 33.sp),
                color = SwoloColors.TextPrimary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = location.uppercase(),
                style = SwoloMetaStyle,
                color = SwoloColors.TextTertiary,
            )
            if (ui.bio.isNotBlank()) {
                Text(
                    text = ui.bio,
                    style = MaterialTheme.typography.bodyLarge,
                    color = SwoloColors.TextSecondary,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            SwoloPrimaryButton(
                text = if (ui.avatarBusy) "Uploading…" else "Change photo",
                onClick = onPickPhoto,
                enabled = !ui.avatarBusy,
                modifier = Modifier.weight(1f),
            )
            SwoloSecondaryButton(
                text = "Account",
                onClick = onOpenAccount,
                modifier = Modifier.weight(1f),
            )
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            IndexHighlight("Check-ins", Icons.Filled.LocationOn, onOpenCheckIns)
            IndexHighlight("Alerts", Icons.Filled.Notifications, onOpenAlerts)
            IndexHighlight("Safety", Icons.Filled.Warning, onOpenSafety)
            IndexHighlight("Photo", Icons.Filled.Add, onPickPhoto)
        }

        if (selectedNames.isNotEmpty()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                selectedNames.forEach { name ->
                    InterestTag(name)
                }
            }
        }

        if (!ui.emailVerified) {
            SwoloNotice(
                text = "Verify your email to unlock posting and messaging. Check your " +
                    "inbox for the link, or resend it from Settings.",
                isError = true,
            )
        }
        if (needsProfile) {
            SwoloNotice(
                text = "Add a photo and a display name so people recognise you at a session.",
            )
        }

        SwoloPosterTile(
            title = "${compact(ui.sections.posts)} posts · " +
                "${compact(ui.sections.upcomingActivities)} upcoming",
            tone = SwoloPosterTone.Tan,
            eyebrow = "Your season",
            footnote = "SWOLO activity",
            metric = compact(ui.sections.completedCommunityEvents),
            unit = "completed",
            modifier = Modifier
                .fillMaxWidth()
                .height(126.dp),
        )

        SwoloDivider()
    }
}

/** A non-interactive interest tag: display only, like the reference tag row. */
@Composable
private fun InterestTag(text: String) {
    Text(
        text = text.uppercase(),
        style = SwoloMetaStyle.copy(fontSize = 9.sp, letterSpacing = 0.9.sp),
        color = SwoloColors.TextSecondary,
        modifier = Modifier
            .clip(RoundedCornerShape(SwoloRadius.Chip))
            .border(1.dp, SwoloColors.HairlineStrong, RoundedCornerShape(SwoloRadius.Chip))
            .padding(horizontal = 10.dp, vertical = 7.dp),
    )
}

/** Short count for six values in two rows, as the reference uses 48.2K. */
private fun compact(value: Int): String = when {
    value >= 1_000_000 -> String.format("%.1fM", value / 1_000_000.0)
    value >= 10_000 -> String.format("%.1fK", value / 1_000.0)
    else -> value.toString()
}

@Composable
private fun IndexHighlight(label: String, icon: ImageVector, onClick: () -> Unit) {
    Column(
        modifier = Modifier
            .width(62.dp)
            .clip(RoundedCornerShape(SwoloRadius.Control))
            .clickable(onClick = onClick)
            .padding(vertical = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(7.dp),
    ) {
        Box(
            modifier = Modifier
                .size(54.dp)
                .clip(CircleShape)
                .border(1.dp, SwoloColors.HairlineStrong, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = SwoloColors.TextPrimary,
                modifier = Modifier.size(19.dp),
            )
        }
        Text(
            text = label.uppercase(),
            style = SwoloMetaStyle.copy(fontSize = 9.sp, letterSpacing = 0.9.sp),
            color = SwoloColors.TextTertiary,
        )
    }
}

/** The ringed portrait. Falls back to a serif initial, never an empty panel. */
@Composable
private fun ProfileAvatar(url: String?, initials: String, onPickPhoto: () -> Unit) {
    val bitmap = rememberRemoteBitmap(url)
    Box(
        modifier = Modifier
            .size(96.dp)
            .clip(CircleShape)
            .border(1.dp, SwoloColors.Hairline, CircleShape)
            .padding(4.dp)
            .border(1.dp, SwoloColors.Tan.copy(alpha = 0.6f), CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        if (bitmap != null) {
            Image(
                bitmap = bitmap.asImageBitmap(),
                contentDescription = "Profile photo",
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize().clip(CircleShape),
            )
        } else {
            Text(
                text = initials.take(1),
                style = SwoloDisplayStyle.copy(fontSize = 38.sp, lineHeight = 42.sp),
                color = SwoloColors.TextPrimary,
            )
        }
        Box(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .size(44.dp)
                .clickable(onClick = onPickPhoto),
            contentAlignment = Alignment.Center,
        ) {
            Box(
                modifier = Modifier
                    .size(26.dp)
                    .clip(CircleShape)
                    .background(SwoloColors.Tan)
                    .border(3.dp, SwoloColors.Ink, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Filled.Add,
                    contentDescription = "Change profile photo",
                    tint = SwoloColors.TanInk,
                    modifier = Modifier.size(13.dp),
                )
            }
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
    Text(
        text = label,
        style = MaterialTheme.typography.titleMedium,
        color = SwoloColors.TextSecondary,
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
}

@Composable
private fun MultiChoice(
    label: String,
    options: List<String>,
    selected: List<String>,
    onToggle: (String) -> Unit,
) {
    Text(
        text = label,
        style = MaterialTheme.typography.titleMedium,
        color = SwoloColors.TextSecondary,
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
}

@Composable
private fun Toggle(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            text = label,
            modifier = Modifier.weight(1f),
            style = MaterialTheme.typography.bodyLarge,
            color = SwoloColors.TextPrimary,
        )
        Spacer(Modifier.width(12.dp))
        Switch(
            checked = checked,
            onCheckedChange = onChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = SwoloColors.TextInverse,
                checkedTrackColor = SwoloColors.Accent,
                uncheckedThumbColor = SwoloColors.TextSecondary,
                uncheckedTrackColor = SwoloColors.InkRaised,
                uncheckedBorderColor = SwoloColors.Hairline,
            ),
        )
    }
}

/** One decode per URL for the ringed portrait. */
@Composable
private fun rememberRemoteBitmap(url: String?): android.graphics.Bitmap? {
    var bitmap by remember(url) { mutableStateOf<android.graphics.Bitmap?>(null) }
    LaunchedEffect(url) {
        bitmap = url?.let { source ->
            withContext(Dispatchers.IO) {
                runCatching { URL(source).openStream().use(BitmapFactory::decodeStream) }.getOrNull()
            }
        }
    }
    return bitmap
}
