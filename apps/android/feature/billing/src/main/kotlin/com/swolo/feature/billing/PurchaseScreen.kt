package com.swolo.feature.billing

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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.swolo.core.ui.components.SwoloBackground
import com.swolo.core.ui.components.SwoloCard
import com.swolo.core.ui.components.SwoloHeader
import com.swolo.core.ui.components.SwoloIconButton
import com.swolo.core.ui.components.SwoloLoading
import com.swolo.core.ui.components.SwoloNotice
import com.swolo.core.ui.components.SwoloPrimaryButton
import com.swolo.core.ui.components.SwoloSecondaryButton
import com.swolo.core.ui.components.SwoloSectionHeader
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloSpacing

/**
 * A single-product Play Billing purchase sheet. The price comes from the
 * SWOLO catalogue, the charge comes from Google Play, and access is granted
 * only after the backend verifies the purchase token.
 */
@Composable
fun PurchaseScreen(
    onBack: () -> Unit,
    viewModel: PurchaseViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsState()
    val activity = LocalContext.current.findActivity()
    val action = ui.action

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
                    contentDescription = "Back",
                    onClick = onBack,
                )
                Spacer(Modifier.width(12.dp))
                SwoloHeader(title = "Purchase", eyebrow = "Google Play")
            }

            if (ui.loading) {
                SwoloLoading(modifier = Modifier.fillMaxWidth())
                return@Column
            }

            ui.product?.let { product ->
                SwoloCard {
                    SwoloSectionHeader(product.kind.replace('_', ' '))
                    Text(
                        text = product.name,
                        style = MaterialTheme.typography.headlineSmall,
                        color = SwoloColors.TextPrimary,
                    )
                    Text(
                        text = product.price.label,
                        style = MaterialTheme.typography.displaySmall,
                        color = SwoloColors.TextPrimary,
                    )
                    Text(
                        text = "Charged by Google Play to your Play account.",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextTertiary,
                    )
                }
            }

            ui.error?.let { message -> SwoloNotice(text = message, isError = true) }
            ui.notice?.let { message -> SwoloNotice(text = message) }

            if (!action.message.isBlank() && action.message != ui.error) {
                Text(
                    text = action.message,
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
            }

            if (activity != null) {
                SwoloPrimaryButton(
                    text = ui.product?.price?.let { "Buy for ${it.label}" } ?: "Buy",
                    onClick = { viewModel.buy(activity) },
                    enabled = action.canBuy,
                    loading = ui.purchasing || ui.busy,
                )
            } else {
                SwoloNotice(text = "This screen needs the main app window to start a purchase.")
            }
            SwoloSecondaryButton(
                text = "Restore purchase",
                onClick = viewModel::restore,
                enabled = ui.playReady && !ui.busy,
            )

            if (ui.entitlements.isNotEmpty()) {
                SwoloCard {
                    SwoloSectionHeader("Active access")
                    ui.entitlements.filter { it.active }.forEach { entitlement ->
                        Text(
                            text = entitlement.key,
                            style = MaterialTheme.typography.bodyMedium,
                            color = SwoloColors.TextPrimary,
                        )
                    }
                }
            }

            Text(
                text = "Refunds and cancellations are handled by Google Play. Your SWOLO access " +
                    "ends when the store reports the purchase as refunded, revoked or expired.",
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextTertiary,
            )
        }
    }
}
