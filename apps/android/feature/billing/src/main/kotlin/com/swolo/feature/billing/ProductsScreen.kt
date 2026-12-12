package com.swolo.feature.billing

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.swolo.core.ui.components.SwoloBackground
import com.swolo.core.ui.components.SwoloCard
import com.swolo.core.ui.components.SwoloHeader
import com.swolo.core.ui.components.SwoloLoading
import com.swolo.core.ui.components.SwoloNotice
import com.swolo.core.ui.components.SwoloPrimaryButton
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

data class ProductsUiState(
    val loading: Boolean = true,
    val items: List<BillingProduct> = emptyList(),
    val error: String? = null,
)

@HiltViewModel
class ProductsViewModel @Inject constructor(
    private val repository: BillingRepository,
) : ViewModel() {
    private val _ui = MutableStateFlow(ProductsUiState())
    val ui: StateFlow<ProductsUiState> = _ui.asStateFlow()

    init {
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            _ui.update { it.copy(loading = true, error = null) }
            runCatching { repository.catalogue() }
                .onSuccess { catalogue ->
                    _ui.value = ProductsUiState(loading = false, items = catalogue.items)
                }
                .onFailure { error ->
                    _ui.value = ProductsUiState(
                        loading = false,
                        error = repository.message(error),
                    )
                }
        }
    }
}

/**
 * Lists real, purchasable products from GET /v1/products. A product with no
 * store product id, or one that is not sold through Play, is shown truthfully
 * as unavailable rather than opening a purchase that cannot complete.
 */
@Composable
fun ProductsScreen(
    onSelect: (String) -> Unit,
    viewModel: ProductsViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsState()

    SwoloBackground {
        Column(modifier = Modifier.fillMaxSize()) {
            SwoloHeader(title = "Sessions & services", eyebrow = "Buy")
            when {
                ui.loading -> SwoloLoading()
                ui.error != null -> Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(SwoloSpacing.Screen),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    SwoloNotice(text = ui.error ?: "Could not load products.", isError = true)
                    SwoloPrimaryButton(text = "Try again", onClick = viewModel::refresh)
                }
                ui.items.isEmpty() -> Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(SwoloSpacing.Screen),
                ) {
                    SwoloNotice(text = "Nothing is on sale right now.")
                }
                else -> LazyColumn(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = SwoloSpacing.Screen),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    items(ui.items, key = { it.id }) { product ->
                        SwoloCard {
                            SwoloSectionHeader(product.kind.replaceFirstChar { it.uppercase() })
                            Text(
                                text = product.name,
                                style = MaterialTheme.typography.titleMedium,
                                color = SwoloColors.TextPrimary,
                            )
                            Text(
                                text = product.price.label,
                                style = MaterialTheme.typography.bodyMedium,
                                color = SwoloColors.TextSecondary,
                            )
                            val available = product.storeProductId != null &&
                                product.purchaseRail == "play_billing"
                            SwoloPrimaryButton(
                                text = if (available) "Buy" else "Not available in the app",
                                onClick = { onSelect(product.id) },
                                enabled = available,
                            )
                        }
                    }
                }
            }
        }
    }
}
