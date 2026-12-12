package com.swolo.app

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString

@Serializable
private data class Me(
    val profile: MeProfile,
    @SerialName("onboarding_complete") val onboardingComplete: Boolean,
    @SerialName("email_verified") val emailVerified: Boolean,
)

@Serializable
private data class ResendVerificationBody(val email: String)

@Serializable
private data class VerifyEmailBody(val token: String)

@Serializable
private data class MeProfile(val username: String)

data class AppUiState(
    val loading: Boolean = true,
    val error: String? = null,
    val onboardingComplete: Boolean = false,
    val emailVerified: Boolean = false,
    val username: String = "",
    val verificationNotice: String? = null,
    val verificationBusy: Boolean = false,
)

@HiltViewModel
class AppViewModel @Inject constructor(
    private val api: ApiTransport,
) : ViewModel() {
    private val _ui = MutableStateFlow(AppUiState())
    val ui: StateFlow<AppUiState> = _ui.asStateFlow()

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(loading = true, error = null) }
            runCatching { api.getJson<Me>("v1/me") }
                .onSuccess { me ->
                    _ui.update {
                        it.copy(
                            loading = false,
                            onboardingComplete = me.onboardingComplete,
                            emailVerified = me.emailVerified,
                            username = me.profile.username,
                        )
                    }
                }
                .onFailure { error ->
                    _ui.update {
                        it.copy(
                            loading = false,
                            error = if (error is ApiException && error.status == 0) {
                                "No connection. Check your network and try again."
                            } else {
                                "Could not load your account. Try again."
                            },
                        )
                    }
                }
        }
    }

    /**
     * Accepts either the full `swolo://auth/verify-email?token=...` link from the
     * email or the bare token. The link is the normal path; the field exists so a
     * tester on a hosted emulator, where the mail client is not on the device, can
     * finish verification without an adb deep link. The token is still checked by
     * the server.
     */
    fun verifyEmail(linkOrToken: String) {
        val token = linkOrToken.trim()
            .substringAfter("token=", linkOrToken.trim())
            .substringBefore('&')
            .trim()
        if (token.isBlank()) {
            _ui.update { it.copy(verificationNotice = "Paste the verification link or its token.") }
            return
        }
        viewModelScope.launch {
            _ui.update {
                it.copy(verificationBusy = true, verificationNotice = null, error = null)
            }
            runCatching {
                api.post(
                    "v1/auth/verify-email",
                    api.json.encodeToString(VerifyEmailBody(token)),
                    expected = 200,
                )
            }.onSuccess {
                _ui.update {
                    it.copy(
                        verificationBusy = false,
                        verificationNotice = "Email verified.",
                    )
                }
                load()
            }.onFailure { error ->
                _ui.update {
                    it.copy(
                        verificationBusy = false,
                        verificationNotice = if (error is ApiException && error.status == 0) {
                            "No connection. Check your network and try again."
                        } else {
                            "That link is not valid any more. Send a new one and try again."
                        },
                    )
                }
            }
        }
    }

    fun resendVerification(email: String) {
        if (email.isBlank()) {
            _ui.update { it.copy(verificationNotice = "Enter the email address you registered with.") }
            return
        }
        viewModelScope.launch {
            _ui.update {
                it.copy(verificationBusy = true, verificationNotice = null, error = null)
            }
            runCatching {
                api.post(
                    "v1/auth/verify-email/resend",
                    api.json.encodeToString(ResendVerificationBody(email.trim())),
                    expected = 202,
                )
            }.onSuccess {
                _ui.update {
                    it.copy(
                        verificationBusy = false,
                        verificationNotice = "If the address needs verification, a new link is on its way.",
                    )
                }
            }.onFailure { error ->
                _ui.update {
                    it.copy(
                        verificationBusy = false,
                        verificationNotice = "Could not resend the verification email. Try again.",
                    )
                }
            }
        }
    }
}
