package com.swolo.feature.billing

import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PurchaseRulesTest {
    @Test
    fun `a purchased matching product is eligible for verification`() {
        assertTrue(PurchaseRules.eligible(1, listOf("swolo_monthly"), "swolo_monthly"))
    }

    @Test
    fun `a pending purchase is never verified`() {
        assertFalse(PurchaseRules.eligible(2, listOf("swolo_monthly"), "swolo_monthly"))
    }

    @Test
    fun `a product without a store mapping is never verified`() {
        assertFalse(PurchaseRules.eligible(1, listOf("swolo_monthly"), null))
    }

    @Test
    fun `a different store product is never verified`() {
        assertFalse(PurchaseRules.eligible(1, listOf("other"), "swolo_monthly"))
    }

    @Test
    fun `buy stays disabled until product and play are ready`() {
        assertFalse(PurchaseRules.status(false, true, false, null).canBuy)
        assertFalse(PurchaseRules.status(true, false, false, null).canBuy)
        assertTrue(PurchaseRules.status(true, true, false, null).canBuy)
        assertFalse(PurchaseRules.status(true, true, true, null).canBuy)
    }
}
