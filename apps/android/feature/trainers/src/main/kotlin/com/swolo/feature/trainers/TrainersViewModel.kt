package com.swolo.feature.trainers

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class TrainerTab { Discover, Professional, Bookings, Premium }

data class TrainersUiState(
    val tab: TrainerTab = TrainerTab.Discover,
    val loading: Boolean = false,
    val detailLoading: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
    val query: TrainerQuery = TrainerQuery(),
    val activities: List<TrainerActivity> = emptyList(),
    val trainers: List<TrainerProfile> = emptyList(),
    val trainerCursor: String? = null,
    val trainerHasMore: Boolean = false,
    val selected: TrainerProfile? = null,
    val selectedServiceId: String? = null,
    val slots: List<TrainerSlot> = emptyList(),
    val reviews: List<TrainerReview> = emptyList(),
    val mine: TrainerProfile? = null,
    val myServices: List<TrainerService> = emptyList(),
    val mySessions: List<TrainerSession> = emptyList(),
    val clientBookings: List<TrainerBooking> = emptyList(),
    val trainerBookings: List<TrainerBooking> = emptyList(),
    val subscription: TrainerSubscriptionState = TrainerSubscriptionState(),
    val payouts: List<TrainerPayout> = emptyList(),
    val busy: String? = null,
)

@HiltViewModel
class TrainersViewModel @Inject constructor(
    private val repository: TrainersRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(TrainersUiState())
    val state: StateFlow<TrainersUiState> = _state.asStateFlow()

    init {
        loadActivities()
        search()
        loadMine()
        loadSubscription()
    }

    private fun loadActivities() {
        viewModelScope.launch {
            runCatching { repository.activities() }
                .onSuccess { activities -> _state.update { it.copy(activities = activities) } }
        }
    }

    fun setTab(tab: TrainerTab) {
        _state.update { it.copy(tab = tab, error = null, notice = null) }
        when (tab) {
            TrainerTab.Professional -> loadMine()
            TrainerTab.Bookings -> loadBookings()
            TrainerTab.Premium -> {
                loadSubscription()
                loadPayouts()
            }
            TrainerTab.Discover -> Unit
        }
    }

    fun setQuery(value: String) = _state.update {
        it.copy(query = it.query.copy(q = value))
    }

    fun setActivity(id: String?) = _state.update {
        it.copy(query = it.query.copy(activityNodeId = id))
    }

    fun setKind(kind: String?) = _state.update {
        it.copy(query = it.query.copy(serviceKind = kind))
    }

    fun setBeginner(enabled: Boolean) = _state.update {
        it.copy(query = it.query.copy(beginnerFriendly = enabled))
    }

    fun clearMessage() = _state.update { it.copy(error = null, notice = null) }

    fun search(loadMore: Boolean = false) {
        val current = _state.value
        if (loadMore && current.trainerCursor == null) return
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            runCatching {
                repository.discover(
                    current.query,
                    if (loadMore) current.trainerCursor else null,
                )
            }.onSuccess { page ->
                _state.update {
                    it.copy(
                        loading = false,
                        trainers = if (loadMore) it.trainers + page.data else page.data,
                        trainerCursor = page.page.nextCursor,
                        trainerHasMore = page.page.hasMore,
                    )
                }
            }.onFailure { error ->
                _state.update { it.copy(loading = false, error = repository.message(error)) }
            }
        }
    }

    fun openTrainer(handle: String) {
        viewModelScope.launch {
            _state.update {
                it.copy(
                    detailLoading = true,
                    error = null,
                    selected = null,
                    selectedServiceId = null,
                    slots = emptyList(),
                    reviews = emptyList(),
                )
            }
            runCatching { repository.profile(handle) }
                .onSuccess { profile ->
                    _state.update { it.copy(detailLoading = false, selected = profile) }
                    profile.services.firstOrNull()?.let { selectService(it.id) }
                    runCatching { repository.reviews(handle) }
                        .onSuccess { page -> _state.update { it.copy(reviews = page.data) } }
                }
                .onFailure { error ->
                    _state.update { it.copy(detailLoading = false, error = repository.message(error)) }
                }
        }
    }

    fun closeTrainer() = _state.update {
        it.copy(selected = null, selectedServiceId = null, slots = emptyList(), reviews = emptyList())
    }

    fun selectService(serviceId: String) {
        val profile = _state.value.selected ?: return
        _state.update { it.copy(selectedServiceId = serviceId, slots = emptyList()) }
        val service = profile.services.firstOrNull { it.id == serviceId } ?: return
        if (service.kind == "one_to_one") {
            viewModelScope.launch {
                runCatching { repository.availability(profile.username, serviceId) }
                    .onSuccess { page -> _state.update { it.copy(slots = page.data) } }
                    .onFailure { error ->
                        // A trainer may not have published availability yet; the
                        // profile still opens, and the UI explains the empty state.
                        _state.update { it.copy(error = repository.message(error)) }
                    }
            }
        }
    }

    fun bookSlot(slot: TrainerSlot) = mutate("book") {
        val profile = _state.value.selected ?: return@mutate ""
        val serviceId = _state.value.selectedServiceId ?: return@mutate ""
        val booking = repository.createBooking(serviceId, startsAt = slot.startsAt)
        loadBookings()
        "Requested with ${profile.professionalName} · ${booking.status}"
    }

    fun bookSession(serviceId: String, sessionId: String) = mutate("book-session") {
        val booking = repository.createBooking(serviceId, sessionId = sessionId)
        loadBookings()
        "Booked · ${booking.status}"
    }

    private fun loadMine() {
        viewModelScope.launch {
            runCatching {
                val mine = repository.mine()
                val services = if (mine != null) repository.myServices() else emptyList()
                val sessions = if (mine != null) repository.sessions(mine.userId) else emptyList()
                Triple(mine, services, sessions)
            }.onSuccess { (mine, services, sessions) ->
                _state.update {
                    it.copy(mine = mine, myServices = services, mySessions = sessions)
                }
            }
        }
    }

    fun apply(
        professionalName: String,
        headline: String,
        bio: String,
        specialities: List<String>,
        experienceYears: Int,
        countryCode: String,
        city: String,
        businessName: String,
        businessEmail: String,
        businessPhone: String,
        operatingAreas: String,
    ) = mutate("apply") {
        val profile = repository.apply(
            ProfessionalApplicationBody(
                professionalName = professionalName.trim(),
                bio = bio.trim(),
                headline = headline.trim().ifBlank { null },
                specialities = specialities,
                experienceYears = experienceYears,
                operatingCountryCode = countryCode.trim().uppercase(),
                operatingCity = city.trim().ifBlank { null },
                businessName = businessName.trim().ifBlank { null },
                businessEmail = businessEmail.trim().ifBlank { null },
                businessPhone = businessPhone.trim().ifBlank { null },
                operatingAreas = operatingAreas
                    .split(',')
                    .map(String::trim)
                    .filter(String::isNotBlank)
                    .take(20),
            ),
        )
        loadMine()
        "Application submitted · ${profile.status.replace('_', ' ')}"
    }

    fun createService(
        kind: String,
        activityId: String,
        title: String,
        description: String,
        durationMinutes: Int,
        capacity: Int,
        price: String,
        currency: String,
    ) = mutate("service") {
        val amount = ((price.toDoubleOrNull() ?: 0.0) * 100).toLong()
        repository.createService(
            ServiceCreateBody(
                kind = kind,
                activityNodeId = activityId,
                title = title.trim(),
                description = description.trim().ifBlank { null },
                durationMinutes = durationMinutes,
                capacity = capacity,
                // A zero price is a free service, never a client-side discount.
                price = if (amount > 0) TrainerMoney(amount, currency.uppercase()) else null,
            ),
        )
        loadMine()
        "Service published"
    }

    fun deactivateService(id: String) = mutate("deactivate-service") {
        repository.deactivateService(id)
        loadMine()
        "Service removed from discovery"
    }

    fun publishAvailability(start: String, end: String) = mutate("availability") {
        val zone = ZoneId.systemDefault().id
        repository.replaceAvailability(
            (1..7).map { day ->
                AvailabilityWindowBody(day, start, end, zone)
            },
        )
        "Availability published in $zone"
    }

    fun scheduleSession(serviceId: String, date: String, time: String, capacity: Int) = mutate("session") {
        val local = LocalDateTime.parse("${date}T${time}")
        val startsAt = local.atZone(ZoneId.systemDefault())
            .withZoneSameInstant(ZoneOffset.UTC)
            .format(DateTimeFormatter.ISO_INSTANT)
        repository.createSession(SessionCreateBody(serviceId, startsAt, capacity))
        loadMine()
        "Session scheduled"
    }

    fun loadBookings() {
        viewModelScope.launch {
            runCatching {
                repository.bookings("client") to repository.bookings("trainer")
            }.onSuccess { (client, trainer) ->
                _state.update {
                    it.copy(
                        clientBookings = client.data,
                        trainerBookings = trainer.data,
                    )
                }
            }
        }
    }

    fun acceptBooking(id: String) = mutate("accept") {
        repository.acceptBooking(id)
        loadBookings()
        "Booking accepted"
    }

    fun declineBooking(id: String) = mutate("decline") {
        repository.declineBooking(id, "Declined by trainer")
        loadBookings()
        "Booking declined"
    }

    fun cancelBooking(id: String) = mutate("cancel-booking") {
        repository.cancelBooking(id, "Cancelled by member")
        loadBookings()
        "Booking cancelled"
    }

    fun markAttendance(id: String, status: String) = mutate("attendance") {
        repository.markAttendance(id, status)
        loadBookings()
        if (status == "completed") "Attendance recorded" else "No-show recorded"
    }

    fun rescheduleBooking(booking: TrainerBooking) = mutate("reschedule") {
        val start = java.time.Instant.parse(booking.startsAt).plusSeconds(86_400)
        val end = java.time.Instant.parse(booking.endsAt).plusSeconds(86_400)
        repository.rescheduleBooking(booking.id, start.toString(), end.toString())
        loadBookings()
        "Booking moved forward one day; the trainer must accept the new time"
    }

    fun reviewBooking(id: String, rating: Int) = mutate("review") {
        repository.review(id, rating, null)
        loadBookings()
        "Review submitted"
    }

    private fun loadSubscription() {
        viewModelScope.launch {
            runCatching { repository.subscription() }
                .onSuccess { subscription -> _state.update { it.copy(subscription = subscription) } }
        }
    }

    fun cancelSubscription() = mutate("cancel-subscription") {
        repository.cancelSubscription(immediate = false)
        loadSubscription()
        "Subscription will end at the period end"
    }

    private fun loadPayouts() {
        viewModelScope.launch {
            runCatching { repository.payouts() }
                .onSuccess { payouts -> _state.update { it.copy(payouts = payouts) } }
        }
    }

    private fun mutate(action: String, block: suspend () -> String) {
        if (_state.value.busy != null) return
        viewModelScope.launch {
            _state.update { it.copy(busy = action, error = null, notice = null) }
            runCatching { block() }
                .onSuccess { message ->
                    _state.update { it.copy(busy = null, notice = message) }
                }
                .onFailure { error ->
                    _state.update { it.copy(busy = null, error = repository.message(error)) }
                }
        }
    }
}
