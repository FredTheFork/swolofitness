package com.swolo.feature.checkins

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class CheckInUiState(
    val loading: Boolean = false,
    val busy: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
    val venues: List<VenueOptionDto> = emptyList(),
    val history: List<CheckInDto> = emptyList(),
    val status: ActiveStatusDto? = null,
    val selectedVenue: VenueOptionDto? = null,
    val visibility: String = "followers",
    val useLocation: Boolean = true,
    val durationMinutes: Int = 120,
    val note: String = "",
    val statusKind: String = "training_now",
    val statusAudience: String = "followers",
    val statusTtl: Int = 90,
    val statusNote: String = "",
)

@HiltViewModel
class CheckInViewModel @Inject constructor(
    private val repository: CheckInRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(CheckInUiState())
    val state: StateFlow<CheckInUiState> = _state.asStateFlow()

    init { load() }

    val active: CheckInDto? get() = _state.value.history.firstOrNull { it.active }

    fun load() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            runCatching { Triple(repository.venues(), repository.history(), repository.status()) }
                .onSuccess { (venues, history, status) ->
                    _state.update {
                        it.copy(
                            loading = false,
                            venues = venues,
                            history = history,
                            status = status,
                            selectedVenue = it.selectedVenue ?: venues.firstOrNull(),
                        )
                    }
                }
                .onFailure { error ->
                    _state.update { it.copy(loading = false, error = repository.message(error)) }
                }
        }
    }

    fun selectVenue(venue: VenueOptionDto) = _state.update { it.copy(selectedVenue = venue) }
    fun setVisibility(value: String) = _state.update { it.copy(visibility = value) }
    fun setUseLocation(value: Boolean) = _state.update { it.copy(useLocation = value) }
    fun setDuration(value: Int) = _state.update { it.copy(durationMinutes = value.coerceIn(15, 720)) }
    fun setNote(value: String) = _state.update { it.copy(note = value) }
    fun setStatusKind(value: String) = _state.update { it.copy(statusKind = value) }
    fun setStatusAudience(value: String) = _state.update { it.copy(statusAudience = value) }
    fun setStatusNote(value: String) = _state.update { it.copy(statusNote = value) }
    fun setStatusTtl(value: Int) = _state.update { it.copy(statusTtl = value.coerceIn(15, 240)) }

    fun checkIn(location: Pair<Double, Double>?) {
        val current = _state.value
        val venue = current.selectedVenue ?: return
        viewModelScope.launch {
            _state.update { it.copy(busy = true, error = null) }
            runCatching {
                repository.create(
                    venueId = venue.id,
                    visibility = current.visibility,
                    latitude = location?.first,
                    longitude = location?.second,
                    durationMinutes = current.durationMinutes,
                    note = current.note.trim().ifBlank { null },
                )
            }.onSuccess {
                _state.update { state ->
                    state.copy(
                        busy = false,
                        notice = if (location == null) {
                            "Checked in as self-reported at ${venue.name}."
                        } else {
                            "Checked in at ${venue.name} with a foreground proximity check."
                        },
                        note = "",
                    )
                }
                load()
            }.onFailure { error ->
                _state.update { it.copy(busy = false, error = repository.message(error)) }
            }
        }
    }

    fun cancel(checkin: CheckInDto) {
        viewModelScope.launch {
            runCatching { repository.cancel(checkin.id) }
                .onSuccess { load() }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun deleteHistory(checkin: CheckInDto) {
        viewModelScope.launch {
            runCatching { repository.deleteHistory(checkin.id) }
                .onSuccess {
                    _state.update { state ->
                        state.copy(
                            history = state.history.filterNot { it.id == checkin.id },
                            notice = "Removed from history and routine learning.",
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun publishStatus() {
        val current = _state.value
        viewModelScope.launch {
            _state.update { it.copy(busy = true, error = null) }
            runCatching {
                repository.setStatus(
                    current.statusKind,
                    current.statusAudience,
                    current.history.firstOrNull { it.active }?.venue?.id,
                    current.statusNote.trim().ifBlank { null },
                    current.statusTtl,
                )
            }.onSuccess { status ->
                _state.update { it.copy(busy = false, status = status, notice = "Active status updated.") }
            }.onFailure { error ->
                _state.update { it.copy(busy = false, error = repository.message(error)) }
            }
        }
    }

    fun clearStatus() {
        viewModelScope.launch {
            runCatching { repository.clearStatus() }
                .onSuccess { _state.update { it.copy(status = null, notice = "Active status cleared.") } }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun clearNotice() = _state.update { it.copy(error = null, notice = null) }
}
