package com.swolo.feature.auth

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import com.swolo.core.ui.components.SwoloCard
import com.swolo.core.ui.components.SwoloField
import com.swolo.core.ui.components.SwoloHeroBackdrop
import com.swolo.core.ui.components.SwoloIconButton
import com.swolo.core.ui.components.SwoloNotice
import com.swolo.core.ui.components.SwoloPrimaryButton
import com.swolo.core.ui.components.SwoloSecondaryButton
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloDisplayStyle
import com.swolo.core.ui.theme.SwoloRadius

@Composable
fun AuthScreen(
    viewModel: SessionViewModel = hiltViewModel(),
    demoHint: Boolean = false,
) {
    val ui by viewModel.ui.collectAsState()
    SwoloHeroBackdrop {
        if (ui.mode == AuthMode.Welcome) {
            WelcomeLayout(ui, viewModel, demoHint)
        } else {
            FormLayout(ui, viewModel, demoHint)
        }
    }
}

/** Wordmark and the single top-right control. */
@Composable
private fun AuthTopBar(mode: AuthMode, onClose: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(
            text = "SWOLO",
            style = SwoloDisplayStyle.copy(fontSize = 22.sp, letterSpacing = 2.4.sp),
            color = SwoloColors.TextPrimary,
        )
        Spacer(Modifier.weight(1f))
        if (mode == AuthMode.Welcome) {
            Text(
                text = "18+",
                style = MaterialTheme.typography.labelMedium,
                color = SwoloColors.TextSecondary,
                modifier = Modifier
                    .clip(RoundedCornerShape(SwoloRadius.Chip))
                    .background(Color.Transparent)
                    .border(1.dp, SwoloColors.HairlineStrong, RoundedCornerShape(SwoloRadius.Chip))
                    .padding(horizontal = 10.dp, vertical = 6.dp),
            )
        } else {
            SwoloIconButton(
                icon = Icons.Filled.Close,
                contentDescription = "Close",
                onClick = onClose,
            )
        }
    }
}

/**
 * Reference composition: the headline sits in the upper half, the photograph is
 * visible through the middle, and the actions anchor to the bottom.
 */
@Composable
private fun WelcomeLayout(ui: AuthUiState, viewModel: SessionViewModel, demoHint: Boolean) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .padding(horizontal = 22.dp)
            .padding(top = 12.dp, bottom = 28.dp),
    ) {
        AuthTopBar(ui.mode) { viewModel.show(AuthMode.Welcome) }
        if (demoHint) {
            Spacer(Modifier.height(10.dp))
            SwoloNotice(text = "TEST MODE — any email and password will sign you in.")
        }
        Spacer(Modifier.weight(0.45f))
        Text(
            text = "Train together.\nFind your people.",
            style = SwoloDisplayStyle.copy(fontSize = 44.sp, lineHeight = 46.sp),
            color = SwoloColors.TextPrimary,
        )
        Spacer(Modifier.height(14.dp))
        Text(
            text = "A private, 18+ community for people who train. Your profile " +
                "is yours: choose what is public and what stays between connections.",
            style = MaterialTheme.typography.bodyLarge,
            color = SwoloColors.TextSecondary,
        )
        Spacer(Modifier.weight(1f))
        AuthMessages(ui)
        Welcome(
            onLogin = { viewModel.show(AuthMode.Login) },
            onRegister = { viewModel.show(AuthMode.Register) },
        )
        Spacer(Modifier.height(10.dp))
        Text(
            text = "You must be 18 or older. Your date of birth is never shown.",
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextTertiary,
        )
    }
}

/** Form modes keep a scrolling column so the keyboard never hides a field. */
@Composable
private fun FormLayout(ui: AuthUiState, viewModel: SessionViewModel, demoHint: Boolean) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .imePadding()
            .padding(horizontal = 22.dp)
            .padding(top = 12.dp, bottom = 28.dp),
    ) {
        AuthTopBar(ui.mode) { viewModel.show(AuthMode.Welcome) }
        Spacer(Modifier.height(26.dp))
        if (demoHint) {
            SwoloNotice(text = "TEST MODE — any email and password will sign you in.")
            Spacer(Modifier.height(10.dp))
        }
        SwoloCard {
            when (ui.mode) {
                AuthMode.Login -> LoginForm(ui, viewModel)
                AuthMode.Register -> RegisterForm(ui, viewModel)
                AuthMode.ForgotPassword -> ForgotForm(ui, viewModel)
                AuthMode.ResetPassword -> ResetForm(ui, viewModel)
                AuthMode.Welcome -> Unit
            }
        }
        AuthMessages(ui)
    }
}

@Composable
private fun AuthMessages(ui: AuthUiState) {
    if (ui.busy) {
        Spacer(Modifier.height(16.dp))
        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(
                color = SwoloColors.Accent,
                strokeWidth = 2.dp,
                modifier = Modifier.size(20.dp),
            )
        }
    }
    ui.error?.let { message ->
        Spacer(Modifier.height(12.dp))
        SwoloNotice(text = message, isError = true)
    }
    ui.notice?.let { message ->
        Spacer(Modifier.height(12.dp))
        SwoloNotice(text = message)
    }
}

@Composable
private fun Welcome(onLogin: () -> Unit, onRegister: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        SwoloPrimaryButton(text = "Create an account", onClick = onRegister)
        SwoloSecondaryButton(text = "Sign in", onClick = onLogin)
    }
}

@Composable
private fun FormTitle(text: String) {
    Text(
        text = text,
        style = SwoloDisplayStyle.copy(fontSize = 28.sp, lineHeight = 30.sp),
        color = SwoloColors.TextPrimary,
    )
    Spacer(Modifier.height(8.dp))
}

@Composable
private fun LoginForm(ui: AuthUiState, viewModel: SessionViewModel) {
    var email by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    FormTitle("Welcome back")
    EmailField(email) { email = it }
    Spacer(Modifier.height(10.dp))
    PasswordField(password) { password = it }
    Spacer(Modifier.height(18.dp))
    SwoloPrimaryButton(
        text = "Sign in",
        onClick = { viewModel.login(email, password) },
        enabled = !ui.busy && email.isNotBlank() && password.isNotBlank(),
        loading = ui.busy,
    )
    Spacer(Modifier.height(6.dp))
    // These two links shared one row and broke "verification" mid-word on a
    // 320 dp screen. Stacked, each keeps its full width at any size.
    Column {
        TextButton(
            onClick = { viewModel.requestPasswordReset(email) },
            enabled = email.isNotBlank(),
            contentPadding = PaddingValues(horizontal = 0.dp),
        ) { Text("Forgot password?") }
        TextButton(
            onClick = { viewModel.resendVerification(email) },
            enabled = email.isNotBlank(),
            contentPadding = PaddingValues(horizontal = 0.dp),
        ) { Text("Resend verification") }
    }
    BackToWelcome(viewModel)
}

@Composable
private fun RegisterForm(ui: AuthUiState, viewModel: SessionViewModel) {
    var email by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var dateOfBirth by rememberSaveable { mutableStateOf("") }
    var accepted by rememberSaveable { mutableStateOf(false) }
    FormTitle("Create your account")
    EmailField(email) { email = it }
    Spacer(Modifier.height(10.dp))
    PasswordField(password, label = "Password (at least 12 characters)") { password = it }
    Spacer(Modifier.height(10.dp))
    SwoloField(
        value = dateOfBirth,
        onValueChange = { dateOfBirth = it },
        label = "Date of birth (YYYY-MM-DD)",
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Text),
        supportingText = "You must be 18 or older. Your date of birth is never shown.",
    )
    Spacer(Modifier.height(8.dp))
    Row(verticalAlignment = Alignment.CenterVertically) {
        Checkbox(
            checked = accepted,
            onCheckedChange = { accepted = it },
            colors = CheckboxDefaults.colors(
                checkedColor = SwoloColors.Accent,
                uncheckedColor = SwoloColors.TextSecondary,
                checkmarkColor = SwoloColors.TextInverse,
            ),
        )
        Text(
            text = "I agree to the Terms and Privacy Policy.",
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextSecondary,
        )
    }
    Spacer(Modifier.height(12.dp))
    SwoloPrimaryButton(
        text = "Create account",
        onClick = { viewModel.register(email, password, dateOfBirth, accepted) },
        enabled = !ui.busy && email.isNotBlank() && password.isNotBlank() && dateOfBirth.isNotBlank(),
        loading = ui.busy,
    )
    Spacer(Modifier.height(4.dp))
    TextButton(onClick = { viewModel.show(AuthMode.Login) }) {
        Text("I already have an account")
    }
    BackToWelcome(viewModel)
}

@Composable
private fun ForgotForm(ui: AuthUiState, viewModel: SessionViewModel) {
    var email by rememberSaveable { mutableStateOf("") }
    FormTitle("Reset your password")
    Text(
        text = "Enter your email and we will send a reset link if an account exists.",
        style = MaterialTheme.typography.bodySmall,
        color = SwoloColors.TextSecondary,
    )
    Spacer(Modifier.height(12.dp))
    EmailField(email) { email = it }
    Spacer(Modifier.height(16.dp))
    SwoloPrimaryButton(
        text = "Send reset link",
        onClick = { viewModel.requestPasswordReset(email) },
        enabled = !ui.busy && email.isNotBlank(),
        loading = ui.busy,
    )
    // A phone that cannot open the swolo:// link (for example a hosted emulator
    // with the mail client on another machine) still reaches the reset form here.
    TextButton(onClick = { viewModel.show(AuthMode.ResetPassword) }) {
        Text("I already have a reset link")
    }
    TextButton(onClick = { viewModel.show(AuthMode.Login) }) {
        Text("Back to sign in")
    }
}

@Composable
private fun ResetForm(ui: AuthUiState, viewModel: SessionViewModel) {
    var token by rememberSaveable { mutableStateOf(ui.resetToken) }
    var password by rememberSaveable { mutableStateOf("") }
    var confirmation by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(ui.resetToken) {
        if (ui.resetToken.isNotBlank()) token = ui.resetToken
    }
    FormTitle("Choose a new password")
    SwoloField(
        value = token,
        onValueChange = { token = it },
        label = "Reset link or token",
        supportingText = "Paste the swolo:// link from the email, or only its token.",
    )
    Spacer(Modifier.height(10.dp))
    PasswordField(password, label = "New password") { password = it }
    Spacer(Modifier.height(10.dp))
    PasswordField(confirmation, label = "Confirm new password") { confirmation = it }
    Spacer(Modifier.height(16.dp))
    SwoloPrimaryButton(
        text = "Update password",
        onClick = { viewModel.resetPassword(token, password) },
        enabled = !ui.busy && token.isNotBlank() && password.length >= 12 &&
            password == confirmation,
        loading = ui.busy,
    )
    TextButton(onClick = { viewModel.show(AuthMode.Login) }) {
        Text("Back to sign in")
    }
}

@Composable
private fun EmailField(value: String, onChange: (String) -> Unit) {
    SwoloField(
        value = value,
        onValueChange = onChange,
        label = "Email",
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
    )
}

@Composable
private fun PasswordField(
    value: String,
    label: String = "Password",
    onChange: (String) -> Unit,
) {
    SwoloField(
        value = value,
        onValueChange = onChange,
        label = label,
        visualTransformation = PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
    )
}

@Composable
private fun BackToWelcome(viewModel: SessionViewModel) {
    TextButton(onClick = { viewModel.show(AuthMode.Welcome) }) {
        Text("Back")
    }
}

