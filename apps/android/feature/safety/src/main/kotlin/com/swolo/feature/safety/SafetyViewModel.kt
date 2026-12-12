package com.swolo.feature.safety

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class SafetyUiState(
    val tab: Int = 0,
    val loading: Boolean = false,
    val busy: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
    val blocked: List<BlockedMember> = emptyList(),
    val contacts: List<TrustedContact> = emptyList(),
    val appeals: List<Appeal> = emptyList(),
    val privacyRequests: List<PrivacyRequest> = emptyList(),
    val targetType: String = "user",
    val targetId: String = "",
    val reason: String = "harassment",
    val detail: String = "",
    val contactName: String = "",
    val contactRelationship: String = "",
    val contactEmail: String = "",
    val contactPhone: String = "",
    val eventId: String = "",
    val selectedContact: String? = null,
    val appealDecisionId: String = "",
    val appealBody: String = "",
    val privacyKind: String = "access",
    val privacyBody: String = "",
)

@HiltViewModel
class SafetyViewModel @Inject constructor(
    private val repository: SafetyRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(SafetyUiState())
    val state: StateFlow<SafetyUiState> = _state.asStateFlow()

    init {
        loadBlocked()
        loadContacts()
        loadAppeals()
        loadPrivacy()
    }

    fun selectTab(tab: Int) {
        _state.update { it.copy(tab = tab, error = null, notice = null) }
        when (tab) {
            0 -> loadBlocked()
            1 -> loadContacts()
            2 -> loadAppeals()
            3 -> loadPrivacy()
        }
    }

    fun clearNotice() = _state.update { it.copy(error = null, notice = null) }

    fun setTargetType(value: String) = _state.update { it.copy(targetType = value) }

    /** Opens the report form with a target supplied by the content surface. */
    fun prepareReport(targetType: String, targetId: String) {
        _state.update {
            it.copy(
                tab = 1,
                targetType = targetType,
                targetId = targetId,
                error = null,
                notice = null,
            )
        }
    }

    fun clearReportTarget() = _state.update { it.copy(targetId = "", detail = "") }
    fun setReason(value: String) = _state.update { it.copy(reason = value) }
    fun setDetail(value: String) = _state.update { it.copy(detail = value) }
    fun setContactName(value: String) = _state.update { it.copy(contactName = value) }
    fun setContactRelationship(value: String) =
        _state.update { it.copy(contactRelationship = value) }
    fun setContactEmail(value: String) = _state.update { it.copy(contactEmail = value) }
    fun setContactPhone(value: String) = _state.update { it.copy(contactPhone = value) }
    fun setEventId(value: String) = _state.update { it.copy(eventId = value) }
    fun setSelectedContact(value: String?) = _state.update { it.copy(selectedContact = value) }
    fun setAppealDecision(value: String) = _state.update { it.copy(appealDecisionId = value) }
    fun setAppealBody(value: String) = _state.update { it.copy(appealBody = value) }
    fun setPrivacyKind(value: String) = _state.update { it.copy(privacyKind = value) }
    fun setPrivacyBody(value: String) = _state.update { it.copy(privacyBody = value) }

    fun loadBlocked() = load {
        val page = repository.blocked()
        _state.update { it.copy(blocked = page.data) }
    }

    fun loadContacts() = load {
        val page = repository.trustedContacts()
        _state.update {
            it.copy(
                contacts = page.data,
                selectedContact = it.selectedContact?.takeIf { id -> page.data.any { c -> c.id == id } }
                    ?: page.data.firstOrNull()?.id,
            )
        }
    }

    fun loadAppeals() = load {
        val page = repository.appeals()
        _state.update { it.copy(appeals = page.data) }
    }

    fun loadPrivacy() = load {
        val page = repository.privacyRequests()
        _state.update { it.copy(privacyRequests = page.data) }
    }

    fun unblock(userId: String) = action("Member unblocked.") {
        repository.unblock(userId)
        val page = repository.blocked()
        _state.update { it.copy(blocked = page.data) }
    }

    fun submitReport() = action("Report submitted for review.") {
        val current = _state.value
        require(current.targetId.isNotBlank()) { "Open the content you want to report." }
        require(current.detail.length >= 3 || current.detail.isBlank()) {
            "Add at least three characters of detail, or leave it empty."
        }
        repository.report(
            ReportBody(
                targetType = current.targetType,
                targetId = current.targetId.trim(),
                reason = current.reason,
                detail = current.detail.trim().ifBlank { null },
            ),
        )
        _state.update { it.copy(targetId = "", detail = "") }
    }

    fun addContact() = action("Trusted contact saved.") {
        val current = _state.value
        require(current.contactName.isNotBlank()) { "Enter a name." }
        require(current.contactEmail.isNotBlank() || current.contactPhone.isNotBlank()) {
            "Add an email address or phone number."
        }
        repository.addTrustedContact(
            TrustedContactBody(
                name = current.contactName.trim(),
                relationship = current.contactRelationship.trim().ifBlank { null },
                email = current.contactEmail.trim().ifBlank { null },
                phone = current.contactPhone.trim().ifBlank { null },
            ),
        )
        _state.update {
            it.copy(contactName = "", contactRelationship = "", contactEmail = "", contactPhone = "")
        }
        val page = repository.trustedContacts()
        _state.update { it.copy(contacts = page.data) }
    }

    fun deleteContact(id: String) = action("Trusted contact removed.") {
        repository.deleteTrustedContact(id)
        val page = repository.trustedContacts()
        _state.update {
            it.copy(
                contacts = page.data,
                selectedContact = it.selectedContact?.takeIf { selected -> selected != id }
                    ?: page.data.firstOrNull()?.id,
            )
        }
    }

    fun shareEvent() = action("Trusted contact can see this event's safety details.") {
        val current = _state.value
        require(current.eventId.isNotBlank()) { "Enter the event ID." }
        val contact = current.selectedContact ?: error("Add and choose a trusted contact first.")
        repository.shareEvent(current.eventId.trim(), contact)
    }

    fun revokeShare() = action("Event safety sharing revoked.") {
        val eventId = _state.value.eventId.trim()
        require(eventId.isNotBlank()) { "Enter the event ID." }
        repository.revokeShare(eventId)
    }

    fun createAppeal() = action("Appeal submitted for independent review.") {
        val current = _state.value
        require(current.appealDecisionId.isNotBlank()) { "Enter the decision ID." }
        require(current.appealBody.length >= 10) { "Explain the appeal in at least ten characters." }
        repository.createAppeal(
            AppealBody(
                decisionId = current.appealDecisionId.trim(),
                body = current.appealBody.trim(),
            ),
        )
        _state.update { it.copy(appealDecisionId = "", appealBody = "") }
        val page = repository.appeals()
        _state.update { it.copy(appeals = page.data) }
    }

    fun createPrivacyRequest() = action("Privacy request submitted.") {
        val current = _state.value
        require(current.privacyBody.length >= 10) { "Describe the request in at least ten characters." }
        repository.createPrivacyRequest(
            PrivacyRequestBody(kind = current.privacyKind, body = current.privacyBody.trim()),
        )
        _state.update { it.copy(privacyBody = "") }
        val page = repository.privacyRequests()
        _state.update { it.copy(privacyRequests = page.data) }
    }

    private fun load(block: suspend () -> Unit) {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            runCatching { block() }
                .onSuccess { _state.update { it.copy(loading = false) } }
                .onFailure { error ->
                    _state.update {
                        it.copy(
                            loading = false,
                            error = when (error) {
                                is IllegalArgumentException -> error.message
                                else -> repository.message(error)
                            },
                        )
                    }
                }
        }
    }

    private fun action(success: String, block: suspend () -> Unit) {
        viewModelScope.launch {
            _state.update { it.copy(busy = true, error = null, notice = null) }
            runCatching { block() }
                .onSuccess {
                    _state.update { it.copy(busy = false, notice = success) }
                }
                .onFailure { error ->
                    _state.update {
                        it.copy(
                            busy = false,
                            error = when (error) {
                                is IllegalArgumentException -> error.message
                                else -> repository.message(error)
                            },
                        )
                    }
                }
        }
    }
}
