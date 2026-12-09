package com.swolo.feature.auth

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel

@Composable
fun AuthScreen(viewModel: SessionViewModel = hiltViewModel()) {
    val ui by viewModel.ui.collectAsState()
    Surface(modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .imePadding()
                .padding(horizontal = 24.dp, vertical = 40.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text("SWOLO", style = MaterialTheme.typography.headlineLarge)
            Spacer(Modifier.height(8.dp))
            Text(
                "Train together. Find your people.",
                style = MaterialTheme.typography.bodyLarge,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(32.dp))

            when (ui.mode) {
                AuthMode.Welcome -> Welcome(
                    onLogin = { viewModel.show(AuthMode.Login) },
                    onRegister = { viewModel.show(AuthMode.Register) },
                )
                AuthMode.Login -> LoginForm(ui, viewModel)
                AuthMode.Register -> RegisterForm(ui, viewModel)
                AuthMode.ForgotPassword -> ForgotForm(ui, viewModel)
                AuthMode.ResetPassword -> ResetForm(ui, viewModel)
            }

            if (ui.busy) {
                Spacer(Modifier.height(20.dp))
                CircularProgressIndicator()
            }
            ui.error?.let { message ->
                Spacer(Modifier.height(16.dp))
                Text(
                    message,
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodyMedium,
                    textAlign = TextAlign.Center,
                )
            }
            ui.notice?.let { message ->
                Spacer(Modifier.height(16.dp))
                Text(
                    message,
                    color = MaterialTheme.colorScheme.primary,
                    style = MaterialTheme.typography.bodyMedium,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

@Composable
private fun Welcome(onLogin: () -> Unit, onRegister: () -> Unit) {
    Text(
        "A private, 18+ community for people who train. Your profile is yours: " +
            "choose what is public and what stays between connections.",
        style = MaterialTheme.typography.bodyMedium,
        textAlign = TextAlign.Center,
    )
    Spacer(Modifier.height(28.dp))
    Button(onClick = onRegister, modifier = Modifier.fillMaxWidth()) {
        Text("Create an account")
    }
    Spacer(Modifier.height(12.dp))
    OutlinedButton(onClick = onLogin, modifier = Modifier.fillMaxWidth()) {
        Text("Sign in")
    }
}

@Composable
private fun LoginForm(ui: AuthUiState, viewModel: SessionViewModel) {
    var email by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    SectionTitle("Welcome back")
    EmailField(email) { email = it }
    Spacer(Modifier.height(12.dp))
    PasswordField(password) { password = it }
    Spacer(Modifier.height(20.dp))
    Button(
        onClick = { viewModel.login(email, password) },
        enabled = !ui.busy && email.isNotBlank() && password.isNotBlank(),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text("Sign in")
    }
    Spacer(Modifier.height(8.dp))
    TextButton(onClick = { viewModel.requestPasswordReset(email) }, enabled = email.isNotBlank()) {
        Text("Forgot password?")
    }
    TextButton(onClick = { viewModel.resendVerification(email) }, enabled = email.isNotBlank()) {
        Text("Resend verification email")
    }
    BackToWelcome(viewModel)
}

@Composable
private fun RegisterForm(ui: AuthUiState, viewModel: SessionViewModel) {
    var email by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var dateOfBirth by rememberSaveable { mutableStateOf("") }
    var accepted by rememberSaveable { mutableStateOf(false) }
    SectionTitle("Create your account")
    EmailField(email) { email = it }
    Spacer(Modifier.height(12.dp))
    PasswordField(password, label = "Password (at least 12 characters)") { password = it }
    Spacer(Modifier.height(12.dp))
    OutlinedTextField(
        value = dateOfBirth,
        onValueChange = { dateOfBirth = it },
        label = { Text("Date of birth (YYYY-MM-DD)") },
        supportingText = { Text("You must be 18 or older. Your date of birth is never shown.") },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Text),
        modifier = Modifier.fillMaxWidth(),
    )
    Spacer(Modifier.height(8.dp))
    Row(verticalAlignment = Alignment.CenterVertically) {
        Checkbox(checked = accepted, onCheckedChange = { accepted = it })
        Text(
            "I agree to the Terms and Privacy Policy.",
            style = MaterialTheme.typography.bodySmall,
        )
    }
    Spacer(Modifier.height(12.dp))
    Button(
        onClick = { viewModel.register(email, password, dateOfBirth, accepted) },
        enabled = !ui.busy && email.isNotBlank() && password.isNotBlank() &&
            dateOfBirth.isNotBlank(),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text("Create account")
    }
    Spacer(Modifier.height(4.dp))
    TextButton(onClick = { viewModel.show(AuthMode.Login) }) {
        Text("I already have an account")
    }
    BackToWelcome(viewModel)
}

@Composable
private fun ForgotForm(ui: AuthUiState, viewModel: SessionViewModel) {
    var email by rememberSaveable { mutableStateOf("") }
    SectionTitle("Reset your password")
    Text(
        "Enter your email and we will send a reset link if an account exists.",
        style = MaterialTheme.typography.bodyMedium,
    )
    Spacer(Modifier.height(16.dp))
    EmailField(email) { email = it }
    Spacer(Modifier.height(16.dp))
    Button(
        onClick = { viewModel.requestPasswordReset(email) },
        enabled = !ui.busy && email.isNotBlank(),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text("Send reset link")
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
    SectionTitle("Choose a new password")
    OutlinedTextField(
        value = token,
        onValueChange = { token = it },
        label = { Text("Reset token") },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
    )
    Spacer(Modifier.height(12.dp))
    PasswordField(password, label = "New password") { password = it }
    Spacer(Modifier.height(12.dp))
    PasswordField(confirmation, label = "Confirm new password") { confirmation = it }
    Spacer(Modifier.height(16.dp))
    Button(
        onClick = { viewModel.resetPassword(token, password) },
        enabled = !ui.busy && token.isNotBlank() && password.length >= 12 &&
            password == confirmation,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text("Update password")
    }
    TextButton(onClick = { viewModel.show(AuthMode.Login) }) {
        Text("Back to sign in")
    }
}

@Composable
private fun EmailField(value: String, onChange: (String) -> Unit) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text("Email") },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun PasswordField(
    value: String,
    label: String = "Password",
    onChange: (String) -> Unit,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label) },
        singleLine = true,
        visualTransformation = PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun SectionTitle(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.headlineSmall,
        textAlign = TextAlign.Center,
        modifier = Modifier.fillMaxWidth(),
    )
    Spacer(Modifier.height(20.dp))
}

@Composable
private fun BackToWelcome(viewModel: SessionViewModel) {
    Spacer(Modifier.height(8.dp))
    TextButton(onClick = { viewModel.show(AuthMode.Welcome) }) {
        Text("Back")
    }
}
