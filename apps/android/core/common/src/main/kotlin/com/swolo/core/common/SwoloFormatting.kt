package com.swolo.core.common

import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Currency
import java.util.Locale

/**
 * Locale-aware presentation for timestamps, numbers and money. All stored
 * timestamps are UTC ISO-8601; display always converts to the viewer's zone.
 */
object SwoloFormatting {
    fun dateTime(
        isoInstant: String,
        zone: ZoneId = ZoneId.systemDefault(),
        locale: Locale = Locale.getDefault(),
    ): String = parse(isoInstant)?.let {
        DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)
            .withLocale(locale)
            .withZone(zone)
            .format(it)
    } ?: isoInstant

    fun date(
        isoInstant: String,
        zone: ZoneId = ZoneId.systemDefault(),
        locale: Locale = Locale.getDefault(),
    ): String = parse(isoInstant)?.let {
        DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)
            .withLocale(locale)
            .withZone(zone)
            .format(it)
    } ?: isoInstant

    fun number(value: Number, locale: Locale = Locale.getDefault()): String =
        NumberFormat.getNumberInstance(locale).format(value)

    fun money(
        minorUnits: Long,
        currencyCode: String,
        locale: Locale = Locale.getDefault(),
    ): String = NumberFormat.getCurrencyInstance(locale).apply {
        runCatching { currency = Currency.getInstance(currencyCode) }
    }.format(minorUnits / 100.0)

    private fun parse(value: String): Instant? = runCatching { Instant.parse(value) }.getOrNull()
}
