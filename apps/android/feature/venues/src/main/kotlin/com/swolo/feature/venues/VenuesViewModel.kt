package com.swolo.feature.venues

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class VenuesUiState(
    val loading: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
    val venues: List<VenueSummary> = emptyList(),
    val markers: List<VenueMapMarker> = emptyList(),
    val taxonomy: List<ActivityNodeDto> = emptyList(),
    val query: String = "",
    val activityId: String? = null,
    val venueType: String? = null,
    val radiusKm: Float = 10f,
    val sort: String? = null,
    val usingLocation: Boolean = false,
    val mapStyleUrl: String = "",
    val locationLatitude: Double? = null,
    val locationLongitude: Double? = null,
    val sharesFavourites: Boolean = false,
    val selected: VenueDetail? = null,
    val detailLoading: Boolean = false,
    val showClaim: Boolean = false,
    val showReport: Boolean = false,
    val showAnnouncement: Boolean = false,
)

@HiltViewModel
class VenuesViewModel @Inject constructor(
    private val repository: VenuesRepository,
) : ViewModel() {

    private val _state = MutableStateFlow(VenuesUiState())
    val state: StateFlow<VenuesUiState> = _state.asStateFlow()

    init {
        loadTaxonomy()
        search()
        loadSharing()
        loadMapStyle()
    }

    private fun loadMapStyle() {
        viewModelScope.launch {
            runCatching { repository.clientConfig() }
                .onSuccess { config ->
                    config.mapStyleUrl?.takeIf { it.isNotBlank() }?.let { url ->
                        _state.update { it.copy(mapStyleUrl = url) }
                    }
                }
        }
    }

    private fun loadSharing() {
        viewModelScope.launch {
            runCatching { repository.favouriteSharing() }
                .onSuccess { shares -> _state.update { it.copy(sharesFavourites = shares) } }
        }
    }

    fun setFavouriteSharing(share: Boolean) {
        viewModelScope.launch {
            runCatching { repository.setFavouriteSharing(share) }
                .onSuccess {
                    _state.update {
                        it.copy(
                            sharesFavourites = share,
                            notice = if (share) {
                                "Saved venues can now add shared-venue matching reasons."
                            } else {
                                "Saved venues are private again."
                            },
                        )
                    }
                }
                .onFailure { error ->
                    _state.update { it.copy(error = repository.message(error)) }
                }
        }
    }

    fun setQuery(value: String) = _state.update { it.copy(query = value) }

    fun setActivity(value: String?) = _state.update {
        it.copy(activityId = if (value == it.activityId) null else value)
    }

    fun setType(value: String?) = _state.update {
        it.copy(venueType = if (value == it.venueType) null else value)
    }

    fun setRadius(value: Float) = _state.update { it.copy(radiusKm = value) }

    fun setSort(value: String?) = _state.update {
        it.copy(sort = if (value == it.sort) null else value)
    }

    fun setUsingLocation(enabled: Boolean) = _state.update { it.copy(usingLocation = enabled) }

    fun clearNotice() = _state.update { it.copy(notice = null, error = null) }

    fun showClaim(show: Boolean) = _state.update { it.copy(showClaim = show) }

    fun showReport(show: Boolean) = _state.update { it.copy(showReport = show) }

    fun showAnnouncement(show: Boolean) = _state.update { it.copy(showAnnouncement = show) }

    fun announce(venueId: String, title: String, body: String, onDone: () -> Unit) {
        viewModelScope.launch {
            runCatching { repository.announce(venueId, title, body) }
                .onSuccess { announcement ->
                    _state.update { state ->
                        val detail = state.selected
                        state.copy(
                            showAnnouncement = false,
                            notice = "Announcement published.",
                            selected = detail?.copy(
                                announcements = listOf(announcement) + detail.announcements,
                            ),
                        )
                    }
                    onDone()
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun clearSelection() = _state.update { it.copy(selected = null) }

    fun loadTaxonomy() {
        viewModelScope.launch {
            runCatching { repository.taxonomy() }
                .onSuccess { result -> _state.update { it.copy(taxonomy = result.data) } }
        }
    }

    fun search(latitude: Double? = null, longitude: Double? = null) {
        val current = _state.value
        val sort = current.sort?.takeIf { option ->
            when (option) {
                "distance" -> latitude != null && longitude != null
                "relevance" -> current.query.isNotBlank()
                else -> true
            }
        }
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null, notice = null) }
            runCatching {
                repository.search(
                    VenueQuery(
                        q = current.query,
                        activityNodeId = current.activityId,
                        venueType = current.venueType,
                        radiusKm = if (latitude != null && longitude != null) {
                            current.radiusKm.toDouble()
                        } else {
                            null
                        },
                        sort = sort,
                        latitude = latitude?.let { round(it) },
                        longitude = longitude?.let { round(it) },
                    ),
                )
            }.onSuccess { page ->
                _state.update { it.copy(loading = false, venues = page.data, markers = page.markers) }
            }.onFailure { error ->
                _state.update { it.copy(loading = false, error = repository.message(error)) }
            }
        }
    }

    fun useLocation(latitude: Double, longitude: Double) {
        _state.update {
            it.copy(
                usingLocation = true,
                locationLatitude = latitude,
                locationLongitude = longitude,
            )
        }
        search(latitude, longitude)
    }

    fun openVenue(venueId: String) {
        viewModelScope.launch {
            _state.update { it.copy(detailLoading = true, error = null) }
            runCatching { repository.detail(venueId) }
                .onSuccess { detail ->
                    _state.update { state ->
                        state.copy(
                            detailLoading = false,
                            selected = detail,
                            venues = state.venues.map { venue ->
                                if (venue.id == detail.id) {
                                    venue.copy(isFavourite = detail.isFavourite)
                                } else {
                                    venue
                                }
                            },
                        )
                    }
                }
                .onFailure { error ->
                    _state.update {
                        it.copy(detailLoading = false, error = repository.message(error))
                    }
                }
        }
    }

    fun toggleFavourite(venueId: String) {
        viewModelScope.launch {
            runCatching { repository.toggleFavourite(venueId) }
                .onSuccess { favourite ->
                    _state.update { state ->
                        state.copy(
                            venues = state.venues.map {
                                if (it.id == venueId) it.copy(isFavourite = favourite) else it
                            },
                            selected = state.selected?.let {
                                if (it.id == venueId) it.copy(isFavourite = favourite) else it
                            },
                            notice = if (favourite) "Saved to favourites." else "Removed from favourites.",
                        )
                    }
                }
                .onFailure { error ->
                    _state.update { it.copy(error = repository.message(error)) }
                }
        }
    }

    fun claim(venueId: String, evidence: String, relationship: String, onDone: () -> Unit) {
        if (evidence.isBlank() || relationship.isBlank()) {
            _state.update { it.copy(error = "Evidence and your relationship to the venue are required.") }
            return
        }
        viewModelScope.launch {
            runCatching { repository.claim(venueId, evidence, relationship) }
                .onSuccess {
                    _state.update {
                        it.copy(showClaim = false, notice = "Claim submitted for staff review.")
                    }
                    onDone()
                }
                .onFailure { error ->
                    _state.update { it.copy(error = repository.message(error)) }
                }
        }
    }

    fun report(venueId: String, reason: String, detail: String?, onDone: () -> Unit) {
        if (reason.isBlank()) {
            _state.update { it.copy(error = "Choose a reason for the report.") }
            return
        }
        viewModelScope.launch {
            runCatching { repository.report(venueId, reason, detail) }
                .onSuccess {
                    _state.update {
                        it.copy(showReport = false, notice = "Thanks — the report was sent for review.")
                    }
                    onDone()
                }
                .onFailure { error ->
                    _state.update { it.copy(error = repository.message(error)) }
                }
        }
    }

    private fun round(value: Double): Double =
        kotlin.math.round(value * 100.0) / 100.0
}
