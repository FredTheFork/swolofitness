import Foundation
import XCTest
@testable import FeatureCommunities

final class CommunityDecodingTests: XCTestCase {
    private func decoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }

    func testClubDecodesMembershipAndPermissions() throws {
        let json = """
        {
          "id": "018f0000-0000-7000-8000-000000000001",
          "name": "Northside Run Club",
          "slug": "northside-run-club",
          "description": "Weekly runs",
          "privacy_mode": "public",
          "member_count": 42,
          "activities": [
            {"id": "018f0000-0000-7000-8000-000000000002", "name": "Running"}
          ],
          "rules": {"version": 1, "body": "Be kind"},
          "venues": [],
          "trainers": [],
          "viewer_membership": "active",
          "viewer_role": "organiser",
          "viewer_permissions": ["club.content.publish", "club.events.manage"],
          "created_at": "2026-12-01T10:00:00.000Z",
          "updated_at": "2026-12-01T10:00:00.000Z"
        }
        """.data(using: .utf8)!

        let club = try decoder().decode(Club.self, from: json)
        XCTAssertEqual(club.name, "Northside Run Club")
        XCTAssertEqual(club.memberCount, 42)
        XCTAssertTrue(club.isMember)
        XCTAssertTrue(club.can("club.events.manage"))
        XCTAssertFalse(club.can("club.roles.manage"))
        XCTAssertEqual(club.rules?.version, 1)
    }

    func testCrewDecodesAvailabilityAndLeaderState() throws {
        let json = """
        {
          "id": "018f0000-0000-7000-8000-000000000003",
          "name": "Wednesday Hills",
          "activity_node_id": "018f0000-0000-7000-8000-000000000002",
          "activity_name": "Running",
          "member_count": 5,
          "join_policy": "request",
          "viewer_status": "active",
          "viewer_role": "leader",
          "availability": [
            {
              "id": "018f0000-0000-7000-8000-000000000004",
              "weekday": 3,
              "start_local_time": "18:00",
              "end_local_time": "19:30",
              "timezone": "Europe/London"
            }
          ]
        }
        """.data(using: .utf8)!

        let crew = try decoder().decode(Crew.self, from: json)
        XCTAssertTrue(crew.isMember)
        XCTAssertTrue(crew.isLeader)
        XCTAssertEqual(crew.availability?.first?.weekday, 3)
        XCTAssertEqual(crew.availability?.first?.startLocalTime, "18:00")
    }

    func testClubInvitationDecodesOptionalProfiles() throws {
        let json = """
        {
          "id": "018f0000-0000-7000-8000-000000000005",
          "club_id": "018f0000-0000-7000-8000-000000000001",
          "club_name": "Northside Run Club",
          "status": "pending",
          "expires_at": "2026-12-15T10:00:00.000Z",
          "created_at": "2026-12-01T10:00:00.000Z"
        }
        """.data(using: .utf8)!

        let invitation = try decoder().decode(ClubInvitation.self, from: json)
        XCTAssertEqual(invitation.clubName, "Northside Run Club")
        XCTAssertNil(invitation.inviter)
        XCTAssertEqual(invitation.status, "pending")
    }

    func testMilestonePayloadDecodesArbitraryJSON() throws {
        let json = """
        {
          "data": [{
            "id": "018f0000-0000-7000-8000-000000000006",
            "kind": "attendance_milestone",
            "achieved_at": "2026-12-01T10:00:00.000Z",
            "payload": {"sessions": 10, "label": "ten sessions"},
            "title": "Ten sessions together"
          }]
        }
        """.data(using: .utf8)!

        let page = try decoder().decode(MilestonePage.self, from: json)
        XCTAssertEqual(page.data.first?.title, "Ten sessions together")
        XCTAssertEqual(page.data.first?.payload?["sessions"], CommunityJSONValue.number(10))
    }
}
