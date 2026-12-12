package com.swolo.feature.billing

import android.app.Activity
import android.content.Context
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class PurchaseUiState(
    val loading: Boolean = true,
    val product: BillingProduct? = null,
    val storeDetails: ProductDetails? = null,
    val playReady: Boolean = false,
    val playReason: String? = null,
    val purchasing: Boolean = false,
    val busy: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
    val entitlements: List<StoreEntitlement> = emptyList(),
) {
    val action: PurchaseUiStatus
        get() = PurchaseRules.status(
            loaded = product != null,
            playReady = playReady,
            purchasing = purchasing,
            error = error,
        )
}

@HiltViewModel
class PurchaseViewModel @Inject constructor(
    private val repository: BillingRepository,
    @ApplicationContext context: Context,
    savedStateHandle: SavedStateHandle,
) : ViewModel() {
    private val gateway = BillingGateway(context)
    private val productId: String = savedStateHandle["productId"] ?: ""
    private val verifying = mutableSetOf<String>()

    private val _ui = MutableStateFlow(PurchaseUiState())
    val ui: StateFlow<PurchaseUiState> = _ui.asStateFlow()

    init {
        gateway.setPurchaseListener { result, purchases ->
            if (result.responseCode == BillingClient.BillingResponseCode.OK) {
                purchases.forEach { purchase -> accept(purchase) }
            } else if (result.responseCode != BillingClient.BillingResponseCode.USER_CANCELED) {
                _ui.update {
                    it.copy(
                        purchasing = false,
                        error = BillingGateway.describe(result),
                    )
                }
            } else {
                _ui.update { it.copy(purchasing = false) }
            }
        }
        if (productId.isBlank()) {
            _ui.update { it.copy(loading = false, error = "No product was selected.") }
        } else {
            load()
        }
    }

    private fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(loading = true, error = null, notice = null) }
            runCatching { repository.product(productId) }
                .onSuccess { product ->
                    _ui.update { it.copy(product = product) }
                    if (product.purchaseRail != "play_billing") {
                        _ui.update {
                            it.copy(
                                loading = false,
                                error = "This product is not sold through Google Play.",
                            )
                        }
                        return@onSuccess
                    }
                    if (product.storeProductId == null) {
                        _ui.update {
                            it.copy(
                                loading = false,
                                error = "This product is not configured in Google Play yet.",
                            )
                        }
                        return@onSuccess
                    }
                    val availability = gateway.connect()
                    val details = if (availability.available) {
                        gateway.product(product.storeProductId, product.kind == "subscription")
                    } else {
                        null
                    }
                    _ui.update {
                        it.copy(
                            loading = false,
                            playReady = availability.available && details != null,
                            playReason = availability.reason
                                ?: if (details == null) "This product is not listed in Google Play." else null,
                            storeDetails = details,
                        )
                    }
                }
                .onFailure { error ->
                    _ui.update {
                        it.copy(loading = false, error = repository.message(error))
                    }
                }
        }
    }

    fun buy(activity: Activity) {
        val state = _ui.value
        val details = state.storeDetails ?: return
        _ui.update { it.copy(purchasing = true, error = null, notice = null) }
        val result = gateway.launch(activity, details)
        if (result.responseCode != BillingClient.BillingResponseCode.OK) {
            _ui.update {
                it.copy(purchasing = false, error = BillingGateway.describe(result))
            }
        }
    }

    private fun accept(purchase: Purchase) {
        val product = _ui.value.product ?: return
        if (!PurchaseRules.verifyPurchase(product, purchase)) return
        if (purchase.isAcknowledged) {
            _ui.update { it.copy(purchasing = false, notice = "This purchase is already active.") }
            return
        }
        val token = purchase.purchaseToken
        if (!verifying.add(token)) return
        viewModelScope.launch {
            _ui.update { it.copy(busy = true, error = null) }
            runCatching { repository.verify(product.id, token) }
                .onSuccess { result ->
                    // Acknowledge only after the backend has stored the
                    // entitlement. An unacknowledged purchase is refunded by
                    // Play, which is the correct outcome for a failed verify.
                    val ack = gateway.acknowledge(token)
                    _ui.update {
                        it.copy(
                            busy = false,
                            purchasing = false,
                            notice = if (ack.responseCode == BillingClient.BillingResponseCode.OK) {
                                "Purchase complete. Your access is active."
                            } else {
                                "Purchase verified. Google Play will finish activation shortly."
                            },
                            entitlements = result.entitlements,
                        )
                    }
                }
                .onFailure { error ->
                    _ui.update {
                        it.copy(
                            busy = false,
                            purchasing = false,
                            error = repository.message(error),
                        )
                    }
                }
            verifying.remove(token)
        }
    }

    fun restore() {
        val product = _ui.value.product ?: return
        if (!_ui.value.playReady || product.storeProductId == null) return
        viewModelScope.launch {
            _ui.update { it.copy(busy = true, error = null, notice = null) }
            runCatching { gateway.purchases() }
                .onSuccess { purchases ->
                    val matching = purchases.filter {
                        PurchaseRules.verifyPurchase(product, it)
                    }
                    if (matching.isEmpty()) {
                        _ui.update {
                            it.copy(busy = false, notice = "No purchase of this product was found on this account.")
                        }
                        return@onSuccess
                    }
                    matching.forEach { accept(it) }
                    _ui.update { it.copy(busy = false) }
                }
                .onFailure { error ->
                    _ui.update { it.copy(busy = false, error = repository.message(error)) }
                }
        }
    }

    override fun onCleared() {
        gateway.close()
        super.onCleared()
    }
}
