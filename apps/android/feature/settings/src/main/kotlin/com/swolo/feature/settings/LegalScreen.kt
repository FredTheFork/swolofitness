package com.swolo.feature.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import com.swolo.core.ui.components.SwoloBackground
import com.swolo.core.ui.components.SwoloCard
import com.swolo.core.ui.components.SwoloHeader
import com.swolo.core.ui.components.SwoloIconButton
import com.swolo.core.ui.components.SwoloLoading
import com.swolo.core.ui.components.SwoloNotice
import com.swolo.core.ui.components.SwoloSecondaryButton
import com.swolo.core.ui.components.SwoloSectionHeader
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

@Serializable
data class LegalLink(
    val url: String? = null,
    val path: String? = null,
    val published: Boolean = false,
)

@Serializable
data class LegalDocument(
    val terms: LegalLink = LegalLink(),
    val privacy: LegalLink = LegalLink(),
    @SerialName("community_guidelines") val communityGuidelines: LegalLink = LegalLink(),
    val support: LegalLink = LegalLink(),
    @SerialName("account_deletion") val accountDeletion: LegalLink = LegalLink(),
)

data class LegalUiState(
    val loading: Boolean = true,
    val error: String? = null,
    val document: LegalDocument? = null,
)

@HiltViewModel
class LegalViewModel @Inject constructor(
    private val api: ApiTransport,
) : ViewModel() {
    private val _ui = MutableStateFlow(LegalUiState())
    val ui: StateFlow<LegalUiState> = _ui.asStateFlow()

    init {
        load()
    }

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(loading = true, error = null) }
            runCatching { api.getJson<LegalDocument>("v1/legal") }
                .onSuccess { document -> _ui.update { it.copy(loading = false, document = document) } }
                .onFailure { error ->
                    _ui.update {
                        it.copy(
                            loading = false,
                            error = if (error is ApiException) {
                                "Could not load the legal documents (${error.status})."
                            } else {
                                "Could not load the legal documents."
                            },
                        )
                    }
                }
        }
    }
}

/**
 * Legal and support entry points are server-driven. A link that is not
 * published yet is shown as unavailable instead of opening a placeholder or a
 * dead URL, so a store reviewer never meets an empty page.
 */
@Composable
fun LegalScreen(
    onBack: () -> Unit,
    viewModel: LegalViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsState()
    val uriHandler = LocalUriHandler.current

    SwoloBackground {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = SwoloSpacing.Screen)
                .padding(top = 12.dp, bottom = SwoloSpacing.BottomBarInset),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                SwoloIconButton(
                    icon = Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = "Back to settings",
                    onClick = onBack,
                )
                Spacer(Modifier.width(12.dp))
                SwoloHeader(title = "Legal & support", eyebrow = "SWOLO")
            }

            if (ui.loading) {
                SwoloLoading(modifier = Modifier.fillMaxWidth())
                return@Column
            }
            ui.error?.let { message ->
                SwoloNotice(text = message, isError = true)
                SwoloSecondaryButton(text = "Try again", onClick = viewModel::load)
            }
            ui.document?.let { document ->
                SwoloCard {
                    SwoloSectionHeader("Policies")
                    DocumentRow("Terms of service", document.terms, uriHandler::openUri)
                    DocumentRow("Privacy policy", document.privacy, uriHandler::openUri)
                    DocumentRow(
                        "Community guidelines",
                        document.communityGuidelines,
                        uriHandler::openUri,
                    )
                }
                SwoloCard {
                    SwoloSectionHeader("Help")
                    DocumentRow("Support", document.support, uriHandler::openUri)
                    DocumentRow(
                        "Delete your account on the web",
                        document.accountDeletion,
                        uriHandler::openUri,
                    )
                }
                if (ui.document?.terms?.published == false) {
                    SwoloNotice(
                        text = "The published policy pages are still being finalised. This row " +
                            "will open them as soon as they are live.",
                    )
                }
            }
        }
    }
}

@Composable
private fun DocumentRow(label: String, link: LegalLink, open: (String) -> Unit) {
    val available = link.published && !link.url.isNullOrBlank()
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        SwoloSecondaryButton(
            text = label,
            onClick = { link.url?.let(open) },
            enabled = available,
        )
        if (!available) {
            Text(
                text = "Not published yet",
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextTertiary,
            )
        }
    }
}
