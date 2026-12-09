import Foundation
import XCTest
@testable import FeatureEvents

final class EventDecodingTests: XCTestCase {
    private func decoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }

    func testEventDecodesCapacityRsvpAndAttendanceSeparately() throws {
        let json = """
        {
          "id": "018f0000-0000-7000-8000-000000000010",
          "title": "Easy Wednesday 5K",
          "activity": {"id": "018f0000-0000-7000-8000-000000000011", "name": "Running"},
          "activity_node_id": "018f0000-0000-7000-8000-000000000011",
          "starts_at": "2026-12-09T18:00:00.000Z",
          "ends_at": "2026-12-09T19:00:00.000Z",
          "timezone": "Europe/London",
          "capacity": 20,
          "waitlist_enabled": true,
          "going_count": 20,
          "waitlist_count": 3,
          "visibility": "public",
          "join_policy": "open",
          "status": "published",
          "is_open_invite": true,
          "viewer_rsvp_state": "going",
          "viewer_waitlist_position": null,
          "viewer_attendance_state": "confirmed",
          "venue": {"id": "018f0000-0000-7000-8000-000000000012", "name": "North Park", "city": "Leeds"},
          "created_at": "2026-12-01T10:00:00.000Z",
          "updated_at": "2026-12-01T10:00:00.000Z"
        }
        """.data(using: .utf8)!

        let event = try decoder().decode(CommunityEvent.self, from: json)
        XCTAssertTrue(event.isFull)
        XCTAssertEqual(event.spotsRemaining, 0)
        XCTAssertEqual(event.viewerRsvpState, "going")
        XCTAssertEqual(event.viewerAttendanceState, "confirmed")
        XCTAssertEqual(event.locationLabel, "North Park · Leeds")
    }

    func testAttendanceLedgerDecodesSummary() throws {
        let json = """
        {
          "data": [{
            "state": "no_show",
            "recorded_at": "2026-12-09T20:00:00.000Z",
            "recorded_by": "018f0000-0000-7000-8000-000000000013"
          }],
          "summary": {"going": 12, "confirmed": 4, "checked_in": 7, "no_show": 1, "cancelled": 0}
        }
        """.data(using: .utf8)!

        let ledger = try decoder().decode(EventAttendanceLedger.self, from: json)
        XCTAssertEqual(ledger.summary.going, 12)
        XCTAssertEqual(ledger.summary.checkedIn, 7)
        XCTAssertEqual(ledger.summary.noShow, 1)
        XCTAssertEqual(ledger.data.first?.state, "no_show")
    }

    func testSeriesDecodesInstances() throws {
        let json = """
        {
          "id": "018f0000-0000-7000-8000-000000000014",
          "title": "Wednesday 5K",
          "rrule": "FREQ=WEEKLY;BYDAY=WE",
          "timezone": "Europe/London",
          "starts_on": "2026-12-02",
          "ends_on": "2026-12-30",
          "instances": [{
            "id": "018f0000-0000-7000-8000-000000000015",
            "title": "Wednesday 5K",
            "starts_at": "2026-12-09T18:00:00.000Z",
            "status": "published",
            "going_count": 8
          }]
        }
        """.data(using: .utf8)!

        let series = try decoder().decode(EventSeriesInfo.self, from: json)
        XCTAssertEqual(series.rrule, "FREQ=WEEKLY;BYDAY=WE")
        XCTAssertEqual(series.instances?.count, 1)
        XCTAssertEqual(series.instances?.first?.goingCount, 8)
    }

    func testFeedbackSummaryDecodesAverageAndOrganiserFlag() throws {
        let json = """
        {
          "event_id": "018f0000-0000-7000-8000-000000000010",
          "average": 4.5,
          "count": 2,
          "viewer_is_organiser": true,
          "data": [
            {"rating": 5, "body": "Great session"},
            {"rating": 4}
          ]
        }
        """.data(using: .utf8)!

        let summary = try decoder().decode(EventFeedbackSummary.self, from: json)
        XCTAssertEqual(summary.average, 4.5)
        XCTAssertEqual(summary.count, 2)
        XCTAssertTrue(summary.viewerIsOrganiser ?? false)
    }
}
