package com.swolo.feature.billing

import com.android.billingclient.api.Purchase
import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class BillingProduct(
    val id: String,
    val kind: String,
    val name: String,
    val price: BillingMoney,
    @SerialName("purchase_rail") val purchaseRail: String,
    @SerialName("store_product_id") val storeProductId: String? = null,
    @SerialName("is_active") val isActive: Boolean = true,
)

@Serializable
data class BillingMoney(
    @SerialName("amount_minor") val amountMinor: Int,
    val currency: String,
) {
    val label: String
        get() {
            val format = java.text.NumberFormat.getCurrencyInstance()
            format.currency = java.util.Currency.getInstance(currency)
            return format.format(amountMinor / 100.0)
        }
}

@Serializable
data class BillingCatalogue(
    val items: List<BillingProduct> = emptyList(),
)

@Serializable
private data class StoreVerifyBody(
    val provider: String = "google",
    val receipt: String,
    @SerialName("product_id") val productId: String,
    @SerialName("order_id") val orderId: String? = null,
)

@Serializable
data class StoreEntitlement(
    val key: String = "",
    val active: Boolean = false,
)

@Serializable
data class StoreVerifyResult(
    val state: String = "",
    @SerialName("order_id") val orderId: String? = null,
    val entitlements: List<StoreEntitlement> = emptyList(),
)

/** Pure mapping used by the screen and its unit test. */
data class PurchaseUiStatus(
    val canBuy: Boolean,
    val message: String,
)

object PurchaseRules {
    fun status(
        loaded: Boolean,
        playReady: Boolean,
        purchasing: Boolean,
        error: String?,
    ): PurchaseUiStatus = when {
        error != null -> PurchaseUiStatus(false, error)
        !loaded -> PurchaseUiStatus(false, "Loading product…")
        !playReady -> PurchaseUiStatus(
            false,
            "Google Play billing is unavailable. Purchases work only in the Play build.",
        )
        purchasing -> PurchaseUiStatus(false, "Finishing your purchase…")
        else -> PurchaseUiStatus(true, "")
    }

    fun verifyPurchase(
        product: BillingProduct,
        purchase: Purchase,
    ): Boolean = eligible(
        purchase.purchaseState,
        purchase.products,
        product.storeProductId,
    )

    fun eligible(
        purchaseState: Int,
        purchasedProductIds: List<String>,
        storeProductId: String?,
    ): Boolean = storeProductId != null &&
        purchaseState == Purchase.PurchaseState.PURCHASED &&
        purchasedProductIds.contains(storeProductId)
}

class BillingRepository @javax.inject.Inject constructor(private val transport: ApiTransport) {
    suspend fun product(productId: String): BillingProduct =
        transport.getJson("v1/products/${encode(productId)}?platform=android")

    suspend fun catalogue(): BillingCatalogue =
        transport.getJson("v1/products?platform=android")

    suspend fun verify(
        productId: String,
        purchaseToken: String,
        orderId: String? = null,
    ): StoreVerifyResult {
        val body = transport.json.encodeToString(
            StoreVerifyBody(
                receipt = purchaseToken,
                productId = productId,
                orderId = orderId,
            ),
        )
        return transport.json.decodeFromString(
            transport.post("v1/store/verify", body, expected = 200),
        )
    }

    fun message(error: Throwable): String = when (error) {
        is ApiException -> when (error.status) {
            0 -> "No connection. Check your network and try again."
            401, 403 -> "Sign in again to finish this purchase."
            409 -> error.problemDetail ?: "This purchase is already linked to an account."
            422 -> error.problemDetail ?: "Google Play did not confirm this purchase."
            else -> error.problemDetail ?: "Purchase failed (${error.status})."
        }
        else -> error.message ?: "Purchase failed."
    }

    private fun encode(value: String): String =
        java.net.URLEncoder.encode(value, Charsets.UTF_8.name())
}
