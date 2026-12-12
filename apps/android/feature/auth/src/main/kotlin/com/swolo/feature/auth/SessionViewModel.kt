package com.swolo.feature.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class AuthMode { Welcome, Login, Register, ForgotPassword, ResetPassword }

data class AuthUiState(
    val mode: AuthMode = AuthMode.Welcome,
    val busy: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
    val resetToken: String = "",
)

@HiltViewModel
class SessionViewModel @Inject constructor(
    private val manager: SessionManager,
) : ViewModel() {
    val state: StateFlow<SessionState> = manager.state

    private val _ui = MutableStateFlow(AuthUiState())
    val ui: StateFlow<AuthUiState> = _ui.asStateFlow()

    init {
        viewModelScope.launch { manager.restore() }
        viewModelScope.launch {
            manager.pendingResetToken.collect { token ->
                if (token != null) {
                    _ui.update {
                        it.copy(
                            mode = AuthMode.ResetPassword,
                            resetToken = token,
                            error = null,
                            notice = "Choose a new password for your account.",
                        )
                    }
                    manager.consumeResetToken()
                }
            }
        }
    }

    fun show(mode: AuthMode) {
        _ui.update { it.copy(mode = mode, error = null, notice = null) }
    }

    fun login(email: String, password: String) = perform {
        manager.login(email.trim(), password)
    }

    fun register(email: String, password: String, dateOfBirth: String, termsAccepted: Boolean) {
        if (!termsAccepted) {
            _ui.update {
                it.copy(error = "Accept the Terms and Privacy Policy to create an account.")
            }
            return
        }
        perform {
            manager.register(
                RegisterRequest(
                    email = email.trim(),
                    password = password,
                    dateOfBirth = dateOfBirth.trim(),
                    locale = "en",
                    timezone = java.util.TimeZone.getDefault().id,
                    acceptedTermsVersion = TERMS_VERSION,
                    acceptedPrivacyVersion = PRIVACY_VERSION,
                    device = DeviceInfo("", "android", "", "en", "UTC"),
                ),
            )
        }
    }

    fun requestPasswordReset(email: String) {
        perform(
            notice = "If an account exists for that address, a reset link is on its way.",
        ) { manager.forgotPassword(email.trim()) }
    }

    fun resetPassword(token: String, newPassword: String) {
        // Accept the bare token or the whole `swolo://auth/reset-password?token=`
        // link, so a tester who copies the link from the email can paste it.
        val trimmed = token.trim()
        val normalized = trimmed.substringAfter("token=", trimmed)
            .substringBefore('&')
            .trim()
        perform(notice = "Password updated. Sign in with your new password.") {
            manager.resetPassword(normalized, newPassword)
            _ui.update { it.copy(mode = AuthMode.Login) }
        }
    }

    fun resendVerification(email: String) {
        perform(notice = "If the address needs verification, a new link is on its way.") {
            manager.resendVerification(email.trim())
        }
    }

    /**
     * TEST MODE entry point (debug builds only). The app shell calls this once
     * at launch so the tester lands in the app without typing anything.
     */
    fun signInForDemo() = perform { manager.login(DEMO_EMAIL, DEMO_PASSWORD) }

    fun logout() {
        viewModelScope.launch { manager.logout() }
    }

    fun handleDeepLink(raw: String) {
        viewModelScope.launch {
            runCatching { manager.handleDeepLink(raw) }
                .onFailure { _ui.update { ui -> ui.copy(error = it.message) } }
        }
    }

    private fun perform(notice: String? = null, block: suspend () -> Unit) {
        viewModelScope.launch {
            _ui.update { it.copy(busy = true, error = null, notice = null) }
            runCatching { block() }
                .onFailure { error ->
                    _ui.update { it.copy(error = humanMessage(error), busy = false) }
                }
                .onSuccess {
                    _ui.update { it.copy(busy = false, notice = notice) }
                }
        }
    }

    private fun humanMessage(error: Throwable): String = when (error) {
        is SessionException.Api -> when {
            error.issues.isNotEmpty() ->
                "The request failed: " +
                    error.issues.joinToString("; ") { "${it.field} ${it.message}" } + "."
            error.status == 400 -> "Check the details you entered and try again."
            error.status == 401 -> "That email and password do not match."
            error.status == 403 -> "This account cannot sign in with that request."
            error.status == 409 -> "That account already exists. Sign in instead."
            error.status == 429 -> "Too many attempts. Wait a moment and try again."
            error.status == 0 -> "No connection. Check your network and try again."
            else -> "Something went wrong (${error.status}). Try again."
        }
        is SessionException.Unauthenticated -> "Your session ended. Sign in again."
        is SessionException.Storage -> "This device could not store the session securely."
        SessionException.InvalidToken -> "The server returned an invalid session."
        else -> error.message ?: "Something went wrong."
    }

    private companion object {
        const val TERMS_VERSION = "2026-01"
        const val PRIVACY_VERSION = "2026-01"
        const val DEMO_EMAIL = "demo@swolo.test"
        const val DEMO_PASSWORD = "demo-password"
    }
}
