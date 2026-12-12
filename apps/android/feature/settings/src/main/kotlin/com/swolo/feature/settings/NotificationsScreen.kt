package com.swolo.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.swolo.core.common.SwoloFormatting
import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import com.swolo.core.ui.components.SwoloBackground
import com.swolo.core.ui.components.SwoloCard
import com.swolo.core.ui.components.SwoloChip
import com.swolo.core.ui.components.SwoloEmpty
import com.swolo.core.ui.components.SwoloHeader
import com.swolo.core.ui.components.SwoloIconButton
import com.swolo.core.ui.components.SwoloLoading
import com.swolo.core.ui.components.SwoloNotice
import com.swolo.core.ui.components.SwoloPrimaryButton
import com.swolo.core.ui.components.SwoloSecondaryButton
import com.swolo.core.ui.components.SwoloStat
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloSpacing
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString

@Serializable
data class NotificationDelivery(
    val channel: String,
    val state: String,
    val attempts: Int = 0,
    @SerialName("last_error") val lastError: String? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
)

@Serializable
data class NotificationItem(
    val id: String,
    val type: String,
    val category: String? = null,
    @SerialName("subject_type") val subjectType: String? = null,
    @SerialName("subject_id") val subjectId: String? = null,
    val payload: Map<String, String> = emptyMap(),
    @SerialName("deep_link") val deepLink: String = "swolo://notifications",
    @SerialName("read_at") val readAt: String? = null,
    @SerialName("created_at") val createdAt: String,
    val deliveries: List<NotificationDelivery> = emptyList(),
)

@Serializable
data class NotificationPage(
    val data: List<NotificationItem> = emptyList(),
    val page: CursorPage = CursorPage(),
)

@Serializable
data class CursorPage(
    @SerialName("next_cursor") val nextCursor: String? = null,
    @SerialName("has_more") val hasMore: Boolean = false,
    val limit: Int = 30,
)

@Serializable
data class UnreadCount(val unread: Int = 0)

@Serializable
private data class ReadReceipt(@SerialName("read_at") val readAt: String)

data class NotificationsUiState(
    val loading: Boolean = true,
    val busy: Boolean = false,
    val error: String? = null,
    val items: List<NotificationItem> = emptyList(),
    val unread: Int = 0,
    val cursor: String? = null,
    val hasMore: Boolean = false,
)

@HiltViewModel
class NotificationsViewModel @Inject constructor(
    private val api: ApiTransport,
) : ViewModel() {
    private val _ui = MutableStateFlow(NotificationsUiState())
    val ui: StateFlow<NotificationsUiState> = _ui.asStateFlow()

    init {
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            _ui.update { it.copy(loading = true, error = null) }
            runCatching {
                val page = api.getJson<NotificationPage>("v1/notifications?limit=40")
                val unread = api.getJson<UnreadCount>("v1/notifications/unread-count")
                page to unread
            }.onSuccess { (page, unread) ->
                _ui.update {
                    it.copy(
                        loading = false,
                        items = page.data,
                        cursor = page.page.nextCursor,
                        hasMore = page.page.hasMore,
                        unread = unread.unread,
                    )
                }
            }.onFailure { error ->
                _ui.update { it.copy(loading = false, error = error.notificationMessage()) }
            }
        }
    }

    fun loadMore() {
        val cursor = _ui.value.cursor ?: return
        viewModelScope.launch {
            _ui.update { it.copy(busy = true, error = null) }
            runCatching {
                api.getJson<NotificationPage>(
                    "v1/notifications?limit=40&cursor=${java.net.URLEncoder.encode(cursor, "UTF-8")}",
                )
            }.onSuccess { page ->
                _ui.update {
                    it.copy(
                        busy = false,
                        items = it.items + page.data,
                        cursor = page.page.nextCursor,
                        hasMore = page.page.hasMore,
                    )
                }
            }.onFailure { error ->
                _ui.update { it.copy(busy = false, error = error.notificationMessage()) }
            }
        }
    }

    fun markRead(item: NotificationItem, onOpen: (String) -> Unit) {
        if (item.readAt == null) {
            viewModelScope.launch {
                runCatching { api.post("v1/notifications/${item.id}/read", expected = 204) }
                _ui.update { state ->
                    state.copy(
                        items = state.items.map {
                            if (it.id == item.id) {
                                it.copy(readAt = java.time.Instant.now().toString())
                            } else {
                                it
                            }
                        },
                        unread = (state.unread - 1).coerceAtLeast(0),
                    )
                }
            }
        }
        onOpen(item.deepLink)
    }

    fun markAllRead() {
        viewModelScope.launch {
            _ui.update { it.copy(busy = true, error = null) }
            runCatching { api.post("v1/notifications/read-all", expected = 204) }
                .onSuccess {
                    val now = java.time.Instant.now().toString()
                    _ui.update { state ->
                        state.copy(
                            busy = false,
                            unread = 0,
                            items = state.items.map { it.copy(readAt = it.readAt ?: now) },
                        )
                    }
                }
                .onFailure { error ->
                    _ui.update { it.copy(busy = false, error = error.notificationMessage()) }
                }
        }
    }

    private fun Throwable.notificationMessage(): String = when (this) {
        is ApiException -> when (status) {
            401, 403 -> "Your session ended or this member is restricted."
            0 -> "No connection. Check your network and try again."
            else -> problemDetail ?: "Request failed ($status)."
        }
        else -> message ?: "Something went wrong."
    }
}

@Composable
fun NotificationsScreen(
    onOpenLink: (String) -> Unit,
    viewModel: NotificationsViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsState()
    SwoloBackground {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = SwoloSpacing.Screen)
                .padding(top = 8.dp, bottom = SwoloSpacing.BottomBarInset),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            SwoloHeader(
                title = "Alerts",
                eyebrow = "Notifications",
                actions = {
                    SwoloIconButton(
                        icon = Icons.Filled.Refresh,
                        contentDescription = "Refresh",
                        onClick = viewModel::refresh,
                    )
                },
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                SwoloStat(value = "${ui.unread}", label = "unread")
                Spacer(Modifier.weight(1f))
                val canMarkAll = !ui.busy && ui.unread > 0
                SwoloChip(
                    text = "Mark all read",
                    selected = false,
                    onClick = { if (canMarkAll) viewModel.markAllRead() },
                    modifier = Modifier.alpha(if (canMarkAll) 1f else 0.4f),
                )
            }
            if (ui.loading) {
                SwoloLoading()
            }
            ui.error?.let { SwoloNotice(text = it, isError = true) }
            if (ui.items.isEmpty() && !ui.loading) {
                SwoloEmpty(
                    title = "No notifications yet.",
                    message = "Activity across your clubs, events and connections appears here.",
                )
            }
            ui.items.forEach { item ->
                SwoloCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            item.type.replace('.', ' ').replaceFirstChar { it.uppercase() },
                            style = MaterialTheme.typography.headlineSmall,
                            color = SwoloColors.TextPrimary,
                            modifier = Modifier.weight(1f),
                        )
                        if (item.readAt == null) {
                            Text(
                                text = "Unread",
                                style = MaterialTheme.typography.labelSmall,
                                color = SwoloColors.TextInverse,
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .background(SwoloColors.Paper)
                                    .padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                    }
                    item.payload["preview"]?.let {
                        Text(
                            it,
                            style = MaterialTheme.typography.bodyMedium,
                            color = SwoloColors.TextSecondary,
                        )
                    }
                    Text(
                        "${(item.category ?: "social").replaceFirstChar { it.uppercase() }} · " +
                            SwoloFormatting.dateTime(item.createdAt),
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextTertiary,
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        SwoloChip(
                            text = "Open",
                            selected = true,
                            onClick = { viewModel.markRead(item, onOpenLink) },
                        )
                        Text(
                            item.deepLink,
                            style = MaterialTheme.typography.labelSmall,
                            color = SwoloColors.TextTertiary,
                        )
                    }
                }
            }
            if (ui.hasMore) {
                SwoloPrimaryButton(
                    text = "Load older",
                    onClick = viewModel::loadMore,
                    enabled = !ui.busy,
                )
            }
        }
    }
}
