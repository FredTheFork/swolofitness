import Foundation
import SwiftUI
import SwoloUI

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
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("New session").swoloEyebrow()
                        Text(repeatWeekly ? "Recurring event" : "Create event")
                            .swoloDisplay(32)
                            .foregroundStyle(SwoloPalette.textPrimary)
                            .fixedSize(horizontal: false, vertical: true)
                        Text("Only a title and an activity are required. The server validates capacity, policy and recurrence.")
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }

                    section("What") {
                        TextField("Title", text: $title)
                            .textFieldStyle(SwoloFieldStyle())
                        TextField("Description", text: $description, axis: .vertical)
                            .textFieldStyle(SwoloFieldStyle())
                            .lineLimit(2...8)
                        Picker("Activity", selection: $activityID) {
                            Text("Choose").tag(Optional<UUID>.none)
                            ForEach(taxonomy.prefix(100)) { activity in
                                Text(activity.name).tag(Optional(activity.id))
                            }
                        }
                        .tint(SwoloPalette.textPrimary)
                        Toggle("Open invite — anyone welcome", isOn: $isOpenInvite)
                            .tint(SwoloPalette.accent)
                    }

                    section("When") {
                        DatePicker("Starts", selection: $startsAt)
                            .tint(SwoloPalette.accent)
                        TextField("Duration (minutes)", text: $duration)
                            .textFieldStyle(SwoloFieldStyle())
                            .keyboardType(.numberPad)
                        Toggle("Repeat weekly", isOn: $repeatWeekly)
                            .tint(SwoloPalette.accent)
                        if repeatWeekly {
                            TextField("Recurrence rule", text: $rrule)
                                .textFieldStyle(SwoloFieldStyle())
                                .textInputAutocapitalization(.characters)
                                .autocorrectionDisabled()
                            TextField("Ends on (YYYY-MM-DD, optional)", text: $endsOn)
                                .textFieldStyle(SwoloFieldStyle())
                            Text(
                                "Supports FREQ=DAILY or FREQ=WEEKLY with INTERVAL, COUNT, UNTIL and BYDAY. The backend materialises instances."
                            )
                            .font(SwoloType.caption)
                            .foregroundStyle(SwoloPalette.textTertiary)
                            .fixedSize(horizontal: false, vertical: true)
                        }
                    }

                    section("Where") {
                        TextField("Venue ID (optional)", text: $venueID)
                            .textFieldStyle(SwoloFieldStyle())
                            .textInputAutocapitalization(.never)
                        TextField("Meeting latitude (optional)", text: $meetingLatitude)
                            .textFieldStyle(SwoloFieldStyle())
                            .keyboardType(.numbersAndPunctuation)
                        TextField("Meeting longitude (optional)", text: $meetingLongitude)
                            .textFieldStyle(SwoloFieldStyle())
                            .keyboardType(.numbersAndPunctuation)
                        TextField("Accessibility details", text: $accessibility, axis: .vertical)
                            .textFieldStyle(SwoloFieldStyle())
                        Toggle("Accessibility details verified", isOn: $accessibilityVerified)
                            .tint(SwoloPalette.accent)
                    }

                    section("Who and capacity") {
                        TextField("Maximum participants (optional)", text: $capacity)
                            .textFieldStyle(SwoloFieldStyle())
                            .keyboardType(.numberPad)
                        Toggle("Offer a waitlist when full", isOn: $waitlistEnabled)
                            .tint(SwoloPalette.accent)
                        Picker("Join policy", selection: $joinPolicy) {
                            Text("Open").tag("open")
                            Text("Request to join").tag("request")
                            Text("Invitation only").tag("invite_only")
                            Text("Members only").tag("members_only")
                        }
                        .tint(SwoloPalette.textPrimary)
                        Picker("Visibility", selection: $visibility) {
                            Text("Public").tag("public")
                            Text("Followers").tag("followers")
                            Text("Connections").tag("connections")
                            Text("Club").tag("club")
                            Text("Crew").tag("crew")
                            Text("Invitation only").tag("invite_only")
                        }
                        .tint(SwoloPalette.textPrimary)
                        TextField("Club ID (optional)", text: $clubID)
                            .textFieldStyle(SwoloFieldStyle())
                            .textInputAutocapitalization(.never)
                        TextField("Crew ID (optional)", text: $crewID)
                            .textFieldStyle(SwoloFieldStyle())
                            .textInputAutocapitalization(.never)
                    }

                    section("Expectations") {
                        Picker("Experience", selection: $level) {
                            Text("All levels").tag("all_levels")
                            Text("Beginner").tag("beginner")
                            Text("Intermediate").tag("intermediate")
                            Text("Advanced").tag("advanced")
                        }
                        .tint(SwoloPalette.textPrimary)
                        Picker("Intensity", selection: $intensity) {
                            Text("Low").tag("low")
                            Text("Moderate").tag("moderate")
                            Text("High").tag("high")
                        }
                        .tint(SwoloPalette.textPrimary)
                        TextField("Required equipment", text: $equipment)
                            .textFieldStyle(SwoloFieldStyle())
                        Toggle("Beginner friendly", isOn: $beginnerFriendly)
                            .tint(SwoloPalette.accent)
                        Toggle("All abilities welcome", isOn: $allAbilities)
                            .tint(SwoloPalette.accent)
                        TextField("Welcome message", text: $welcome, axis: .vertical)
                            .textFieldStyle(SwoloFieldStyle())
                    }

                    section("Safety and payment") {
                        TextField("Organiser contact note", text: $organiserContact, axis: .vertical)
                            .textFieldStyle(SwoloFieldStyle())
                        TextField("Emergency contact procedure", text: $emergencyContact, axis: .vertical)
                            .textFieldStyle(SwoloFieldStyle())
                        TextField("Cancellation policy", text: $cancellationPolicy, axis: .vertical)
                            .textFieldStyle(SwoloFieldStyle())
                        TextField("Price in minor units (optional)", text: $price)
                            .textFieldStyle(SwoloFieldStyle())
                            .keyboardType(.numberPad)
                        TextField("Currency (ISO 4217)", text: $currency)
                            .textFieldStyle(SwoloFieldStyle())
                            .textInputAutocapitalization(.characters)
                        Toggle("Allow maybe", isOn: $allowMaybe)
                            .tint(SwoloPalette.accent)
                        Toggle("Require attendance confirmation", isOn: $attendanceConfirmation)
                            .tint(SwoloPalette.accent)
                    }
                }
                .padding(.horizontal, SwoloMetrics.screenPadding)
                .padding(.top, 8)
                .padding(.bottom, 32)
            }
            .swoloCanvas()
            .navigationTitle(repeatWeekly ? "New recurring event" : "New event")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(SwoloPalette.ink, for: .navigationBar)
            .toolbarColorScheme(.dark, for: .navigationBar)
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
                    .fontWeight(.semibold)
                    .disabled(
                        model.busy
                            || title.trimmingCharacters(in: .whitespaces).isEmpty
                            || activityID == nil
                            || (repeatWeekly && rrule.trimmingCharacters(in: .whitespaces).isEmpty)
                    )
                }
            }
            .tint(SwoloPalette.accent)
            .onAppear {
                if activityID == nil { activityID = taxonomy.first?.id }
            }
        }
    }

    private func section<Content: View>(
        _ heading: String,
        @ViewBuilder content: () -> Content
    ) -> some View {
        SwoloCard {
            SwoloSectionHeader(heading)
            content()
        }
    }
}
