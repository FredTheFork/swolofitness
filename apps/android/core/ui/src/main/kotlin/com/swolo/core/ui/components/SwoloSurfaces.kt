package com.swolo.core.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import com.swolo.core.ui.R
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloRadius

/**
 * Full-bleed photographic hero with the reference scrim: the image is readable at
 * the top and resolves into the canvas at the bottom, so headline and controls
 * always have contrast.
 */
@Composable
fun SwoloHeroBackdrop(
    modifier: Modifier = Modifier,
    content: @Composable BoxScope.() -> Unit,
) {
    Box(modifier = modifier.fillMaxSize()) {
        Image(
            painter = painterResource(id = R.drawable.swolo_hero),
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize(),
        )
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    // Headline and body copy sit on the upper third, so the scrim is
                    // strongest there and opens up around the middle of the photo.
                    Brush.verticalGradient(
                        0.00f to SwoloColors.Ink.copy(alpha = 0.90f),
                        0.26f to SwoloColors.Ink.copy(alpha = 0.64f),
                        0.48f to SwoloColors.Ink.copy(alpha = 0.38f),
                        0.72f to SwoloColors.Ink.copy(alpha = 0.78f),
                        0.90f to SwoloColors.Ink,
                    ),
                ),
        )
        content()
    }
}

/**
 * Dark input surface in the shared language. Label carries the field name, so
 * call sites keep their existing labels without extra layout.
 */
@Composable
fun SwoloField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    singleLine: Boolean = true,
    minLines: Int = 1,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    visualTransformation: VisualTransformation = VisualTransformation.None,
    supportingText: String? = null,
    enabled: Boolean = true,
) {
    val shape = RoundedCornerShape(SwoloRadius.Control)
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        singleLine = singleLine,
        minLines = minLines,
        enabled = enabled,
        shape = shape,
        keyboardOptions = keyboardOptions,
        visualTransformation = visualTransformation,
        textStyle = MaterialTheme.typography.bodyLarge,
        supportingText = supportingText?.let { { Text(it) } },
        colors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = SwoloColors.TextPrimary,
            unfocusedTextColor = SwoloColors.TextPrimary,
            disabledTextColor = SwoloColors.TextTertiary,
            focusedContainerColor = SwoloColors.InkRaised,
            unfocusedContainerColor = SwoloColors.InkRaised,
            disabledContainerColor = SwoloColors.InkRaised,
            focusedBorderColor = SwoloColors.Accent,
            unfocusedBorderColor = SwoloColors.Hairline,
            disabledBorderColor = SwoloColors.Hairline,
            focusedLabelColor = SwoloColors.Accent,
            unfocusedLabelColor = SwoloColors.TextSecondary,
            cursorColor = SwoloColors.Accent,
            focusedSupportingTextColor = SwoloColors.TextTertiary,
            unfocusedSupportingTextColor = SwoloColors.TextTertiary,
        ),
        modifier = modifier.fillMaxWidth(),
    )
}

/** Base card corner radius, exposed for sheets and media containers. */
val SwoloCardShape = RoundedCornerShape(SwoloRadius.Card)

