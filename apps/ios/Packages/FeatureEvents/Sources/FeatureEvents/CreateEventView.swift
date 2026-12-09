import Foundation
import SwiftUI

struct CreateEventView: View {
    @ObservedObject var model: EventsModel
    let taxonomy: [EventActivity]
    @Environment(\.dismiss) private var dismiss

    @State private var title = ""
    @State private var description = ""
    @State private var activityID: UUID?
    @State private var venueID = ""
    @State private var clubID = ""
    @State private var crewID = ""
    @State private var meetingLatitude = ""
    @State private var meetingLongitude = ""
    @State private var startsAt = Date().addingTimeInterval(3600)
    @State private var duration = "60"
    @State private var capacity = ""
    @State private var waitlistEnabled = true
    @State private var visibility = "public"
    @State private var joinPolicy = "open"
    @State private var level = "all_levels"
    @State private var intensity = "moderate"
    @State private var equipment = ""
    @State private var accessibility = ""
    @State private var accessibilityVerified = false
    @State private var isOpenInvite = true
    @State private var price = ""
    @State private var currency = "GBP"
    @State private var cancellationPolicy = ""
    @State private var allowMaybe = true
    @State private var attendanceConfirmation = true
    @State private var beginnerFriendly = true
    @State private var allAbilities = true
    @State private var welcome = ""
    @State private var emergencyContact = ""
    @State private var organiserContact = ""
    @State private var repeatWeekly = false
    @State private var rrule = "FREQ=WEEKLY;BYDAY=WE"
    @State private var endsOn = ""

    private var startsAtISO: String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        return formatter.string(from: startsAt)
    }

    private var startsOn: String {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone.current
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: startsAt)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("What") {
                    TextField("Title", text: $title)
                    TextField("Description", text: $description, axis: .vertical)
                        .lineLimit(2...8)
                    Picker("Activity", selection: $activityID) {
                        Text("Choose").tag(Optional<UUID>.none)
                        ForEach(taxonomy.prefix(100)) { activity in
                            Text(activity.name).tag(Optional(activity.id))
                        }
                    }
                    Toggle("Open invite — anyone welcome", isOn: $isOpenInvite)
                }

                Section("When") {
                    DatePicker("Starts", selection: $startsAt)
                    TextField("Duration (minutes)", text: $duration)
                        .keyboardType(.numberPad)
                    Toggle("Repeat weekly", isOn: $repeatWeekly)
                    if repeatWeekly {
                        TextField("Recurrence rule", text: $rrule)
                            .textInputAutocapitalization(.characters)
                            .autocorrectionDisabled()
                        TextField("Ends on (YYYY-MM-DD, optional)", text: $endsOn)
                        Text("Supports FREQ=DAILY or FREQ=WEEKLY with INTERVAL, COUNT, UNTIL and BYDAY. The backend materialises instances.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }

                Section("Where") {
                    TextField("Venue ID (optional)", text: $venueID)
                        .textInputAutocapitalization(.never)
                    TextField("Meeting latitude (optional)", text: $meetingLatitude)
                        .keyboardType(.numbersAndPunctuation)
                    TextField("Meeting longitude (optional)", text: $meetingLongitude)
                        .keyboardType(.numbersAndPunctuation)
                    TextField("Accessibility details", text: $accessibility, axis: .vertical)
                    Toggle("Accessibility details verified", isOn: $accessibilityVerified)
                }

                Section("Who and capacity") {
                    TextField("Maximum participants (optional)", text: $capacity)
                        .keyboardType(.numberPad)
                    Toggle("Offer a waitlist when full", isOn: $waitlistEnabled)
                    Picker("Join policy", selection: $joinPolicy) {
                        Text("Open").tag("open")
                        Text("Request to join").tag("request")
                        Text("Invitation only").tag("invite_only")
                        Text("Members only").tag("members_only")
                    }
                    Picker("Visibility", selection: $visibility) {
                        Text("Public").tag("public")
                        Text("Followers").tag("followers")
                        Text("Connections").tag("connections")
                        Text("Club").tag("club")
                        Text("Crew").tag("crew")
                        Text("Invitation only").tag("invite_only")
                    }
                    TextField("Club ID (optional)", text: $clubID)
                        .textInputAutocapitalization(.never)
                    TextField("Crew ID (optional)", text: $crewID)
                        .textInputAutocapitalization(.never)
                }

                Section("Expectations") {
                    Picker("Experience", selection: $level) {
                        Text("All levels").tag("all_levels")
                        Text("Beginner").tag("beginner")
                        Text("Intermediate").tag("intermediate")
                        Text("Advanced").tag("advanced")
                    }
                    Picker("Intensity", selection: $intensity) {
                        Text("Low").tag("low")
                        Text("Moderate").tag("moderate")
                        Text("High").tag("high")
                    }
                    TextField("Required equipment", text: $equipment)
                    Toggle("Beginner friendly", isOn: $beginnerFriendly)
                    Toggle("All abilities welcome", isOn: $allAbilities)
                    TextField("Welcome message", text: $welcome, axis: .vertical)
                }

                Section("Safety and payment") {
                    TextField("Organiser contact note", text: $organiserContact, axis: .vertical)
                    TextField("Emergency contact procedure", text: $emergencyContact, axis: .vertical)
                    TextField("Cancellation policy", text: $cancellationPolicy, axis: .vertical)
                    TextField("Price in minor units (optional)", text: $price)
                        .keyboardType(.numberPad)
                    TextField("Currency (ISO 4217)", text: $currency)
                        .textInputAutocapitalization(.characters)
                    Toggle("Allow maybe", isOn: $allowMaybe)
                    Toggle("Require attendance confirmation", isOn: $attendanceConfirmation)
                }
            }
            .navigationTitle(repeatWeekly ? "New recurring event" : "New event")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Publish") {
                        Task {
                            guard let activityID else { return }
                            let input = EventCreateInput(
                                title: title,
                                description: description.isEmpty ? nil : description,
                                activityNodeId: activityID,
                                venueId: UUID(uuidString: venueID.trimmingCharacters(in: .whitespaces)),
                                meetingPointLatitude: Double(meetingLatitude),
                                meetingPointLongitude: Double(meetingLongitude),
                                startsAt: startsAtISO,
                                timezone: TimeZone.current.identifier,
                                durationMinutes: Int(duration),
                                capacity: Int(capacity),
                                waitlistEnabled: waitlistEnabled,
                                visibility: visibility,
                                joinPolicy: joinPolicy,
                                clubId: UUID(uuidString: clubID.trimmingCharacters(in: .whitespaces)),
                                crewId: UUID(uuidString: crewID.trimmingCharacters(in: .whitespaces)),
                                level: level,
                                intensity: intensity,
                                equipment: equipment.isEmpty ? nil : equipment,
                                accessibilityNotes: accessibility.isEmpty ? nil : accessibility,
                                accessibilityVerified: accessibilityVerified,
                                isOpenInvite: isOpenInvite,
                                priceAmountMinor: Int(price),
                                priceCurrencyCode: price.isEmpty ? nil : currency,
                                cancellationPolicy: cancellationPolicy.isEmpty ? nil : cancellationPolicy,
                                allowMaybe: allowMaybe,
                                attendanceConfirmationRequired: attendanceConfirmation,
                                beginnerFriendly: beginnerFriendly,
                                allAbilitiesWelcome: allAbilities,
                                welcomeMessage: welcome.isEmpty ? nil : welcome,
                                emergencyContactNote: emergencyContact.isEmpty ? nil : emergencyContact,
                                organiserContactNote: organiserContact.isEmpty ? nil : organiserContact
                            )
                            let created = await model.createEvent(
                                input: input,
                                repeatWeekly: repeatWeekly,
                                rrule: rrule,
                                startsOn: startsOn,
                                endsOn: endsOn
                            )
                            if created { dismiss() }
                        }
                    }
                    .disabled(
                        model.busy
                            || title.trimmingCharacters(in: .whitespaces).isEmpty
                            || activityID == nil
                            || (repeatWeekly && rrule.trimmingCharacters(in: .whitespaces).isEmpty)
                    )
                }
            }
            .onAppear {
                if activityID == nil { activityID = taxonomy.first?.id }
            }
        }
    }
}
