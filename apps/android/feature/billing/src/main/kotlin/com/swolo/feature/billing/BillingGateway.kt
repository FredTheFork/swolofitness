package com.swolo.feature.billing

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import com.android.billingclient.api.AcknowledgePurchaseParams
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine

/** Finds the Activity a Composable is hosted in, for the Play purchase sheet. */
tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

data class BillingAvailability(
    val available: Boolean,
    val reason: String? = null,
)

/**
 * Thin coroutine wrapper over the Play Billing client. It holds no business
 * state: the repository verifies every purchase on the server before anything
 * is acknowledged or granted.
 */
class BillingGateway(context: Context) {
    private val appContext = context.applicationContext
    private var listener: ((BillingResult, List<Purchase>) -> Unit)? = null

    private val purchasesUpdated = PurchasesUpdatedListener { result, purchases ->
        listener?.invoke(result, purchases ?: emptyList())
    }

    private val client: BillingClient = BillingClient.newBuilder(appContext)
        .setListener(purchasesUpdated)
        .enablePendingPurchases()
        .build()

    fun setPurchaseListener(callback: ((BillingResult, List<Purchase>) -> Unit)?) {
        listener = callback
    }

    suspend fun connect(): BillingAvailability {
        if (client.isReady) return BillingAvailability(true)
        return suspendCancellableCoroutine { continuation ->
            client.startConnection(object : BillingClientStateListener {
                override fun onBillingSetupFinished(result: BillingResult) {
                    if (!continuation.isActive) return
                    continuation.resume(
                        if (result.responseCode == BillingClient.BillingResponseCode.OK) {
                            BillingAvailability(true)
                        } else {
                            BillingAvailability(false, describe(result))
                        },
                    )
                }

                override fun onBillingServiceDisconnected() {
                    // The client reconnects on the next call; the UI reports the
                    // refusal instead of pretending the purchase worked.
                }
            })
        }
    }

    suspend fun product(storeProductId: String, subscription: Boolean): ProductDetails? {
        val type = if (subscription) {
            BillingClient.ProductType.SUBS
        } else {
            BillingClient.ProductType.INAPP
        }
        val params = QueryProductDetailsParams.newBuilder()
            .setProductList(
                listOf(
                    QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(storeProductId)
                        .setProductType(type)
                        .build(),
                ),
            )
            .build()
        return suspendCancellableCoroutine { continuation ->
            client.queryProductDetailsAsync(params) { result, details ->
                if (!continuation.isActive) return@queryProductDetailsAsync
                if (result.responseCode != BillingClient.BillingResponseCode.OK) {
                    continuation.resume(null)
                } else {
                    continuation.resume(details.firstOrNull())
                }
            }
        }
    }

    fun launch(activity: Activity, details: ProductDetails): BillingResult {
        val offerToken = details.subscriptionOfferDetails?.firstOrNull()?.offerToken
        val productParams = BillingFlowParams.ProductDetailsParams.newBuilder()
            .setProductDetails(details)
            .apply { if (offerToken != null) setOfferToken(offerToken) }
            .build()
        val params = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(listOf(productParams))
            .build()
        return client.launchBillingFlow(activity, params)
    }

    suspend fun acknowledge(purchaseToken: String): BillingResult =
        suspendCancellableCoroutine { continuation ->
            val params = AcknowledgePurchaseParams.newBuilder()
                .setPurchaseToken(purchaseToken)
                .build()
            client.acknowledgePurchase(params) { result ->
                if (continuation.isActive) continuation.resume(result)
            }
        }

    suspend fun purchases(): List<Purchase> {
        val results = mutableListOf<Purchase>()
        for (type in listOf(BillingClient.ProductType.INAPP, BillingClient.ProductType.SUBS)) {
            val params = QueryPurchasesParams.newBuilder().setProductType(type).build()
            val page = suspendCancellableCoroutine { continuation ->
                client.queryPurchasesAsync(params) { result, purchases ->
                    if (!continuation.isActive) return@queryPurchasesAsync
                    continuation.resume(
                        if (result.responseCode == BillingClient.BillingResponseCode.OK) {
                            purchases
                        } else {
                            emptyList()
                        },
                    )
                }
            }
            results += page
        }
        return results
    }

    fun close() {
        listener = null
        client.endConnection()
    }

    companion object {
        fun describe(result: BillingResult): String = when (result.responseCode) {
            BillingClient.BillingResponseCode.OK -> "Ready"
            BillingClient.BillingResponseCode.USER_CANCELED -> "Purchase cancelled."
            BillingClient.BillingResponseCode.SERVICE_UNAVAILABLE,
            BillingClient.BillingResponseCode.SERVICE_DISCONNECTED,
            -> "Google Play is not available on this device."
            BillingClient.BillingResponseCode.BILLING_UNAVAILABLE ->
                "In-app purchases are not available for this account."
            BillingClient.BillingResponseCode.ITEM_UNAVAILABLE ->
                "This product is not available in your country yet."
            BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED ->
                "You already own this product. Restore it to activate it."
            BillingClient.BillingResponseCode.NETWORK_ERROR ->
                "Google Play could not be reached. Check your connection."
            else -> result.debugMessage.ifBlank { "Google Play returned ${result.responseCode}." }
        }
    }
}
