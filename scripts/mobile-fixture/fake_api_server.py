#!/usr/bin/env python3
"""Deterministic fake SWOLO API for the iOS simulator preview job.

TEST-ONLY FIXTURE. This script runs only on a GitHub-hosted macOS runner while
Maestro drives the Debug simulator build. It is not part of the app, the
backend or any production path, and every record below is synthetic.

The Debug build already points at http://localhost:3000, so the simulator
reaches this server through the macOS host loopback interface. Unknown routes
return an RFC 9457-style problem plus an "UNMATCHED" log line, which the
workflow surfaces as a warning annotation.
"""

from __future__ import annotations

import argparse
import base64
import json
import struct
import sys
import zlib
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

# --- Identifiers (fixed so screenshots are deterministic) -------------------

VIEWER_ID = "10000000-0000-4000-8000-000000000001"
MAYA_ID = "20000000-0000-4000-8000-000000000002"
TOM_ID = "20000000-0000-4000-8000-000000000003"
SESSION_ID = "30000000-0000-4000-8000-000000000001"
DEVICE_ID = "30000000-0000-4000-8000-000000000002"
CLUB_ID = "40000000-0000-4000-8000-000000000001"
CREW_ID = "40000000-0000-4000-8000-000000000002"
VENUE_ID = "50000000-0000-4000-8000-000000000001"
EVENT_ID = "60000000-0000-4000-8000-000000000001"
POST1_ID = "70000000-0000-4000-8000-000000000001"
POST2_ID = "70000000-0000-4000-8000-000000000002"
POST3_ID = "70000000-0000-4000-8000-000000000003"
MEDIA_POST_ID = "71000000-0000-4000-8000-000000000001"
MEDIA_MOMENT_ID = "71000000-0000-4000-8000-000000000002"
MOMENT_ID = "80000000-0000-4000-8000-000000000001"
PROMPT_ID = "80000000-0000-4000-8000-000000000002"
CONVERSATION_ID = "90000000-0000-4000-8000-000000000001"
MESSAGE_ID = "90000000-0000-4000-8000-000000000002"
CHECKIN_ID = "a0000000-0000-4000-8000-000000000001"
SERVICE_ID = "b0000000-0000-4000-8000-000000000001"
QUALIFICATION_ID = "b0000000-0000-4000-8000-000000000002"
ACTIVITY_STRENGTH = "c0000000-0000-4000-8000-000000000001"
ACTIVITY_RUNNING = "c0000000-0000-4000-8000-000000000002"
ACTIVITY_CYCLING = "c0000000-0000-4000-8000-000000000003"
ACTIVITY_YOGA = "c0000000-0000-4000-8000-000000000004"
REC_MAYA_ID = "d0000000-0000-4000-8000-000000000001"
REC_TOM_ID = "d0000000-0000-4000-8000-000000000002"

CREATED = "2026-12-01T08:00:00Z"
IMAGE_BASE = "http://localhost:3000/fixture/images"
PASSWORD_EMAIL = "member@swolo.test"

CURSOR_END = {"next_cursor": None, "has_more": False, "limit": 20}


def uuid_tail(n: int) -> str:
    return f"{n:012d}"


# --- Fixture builders --------------------------------------------------------


def author(user_id, username, display_name, verified=False):
    return {
        "user_id": user_id,
        "username": username,
        "display_name": display_name,
        "avatar_url": None,
        "verified_professional": verified,
        "muted": False,
    }


def community_profile(user_id, username, display_name, verified=False):
    return {
        "user_id": user_id,
        "username": username,
        "display_name": display_name,
        "avatar_url": None,
        "verified_professional": verified,
    }


def event_profile(user_id, username, display_name, verified=False):
    return {
        "user_id": user_id,
        "username": username,
        "display_name": display_name,
        "avatar_url": None,
        "verified_professional": verified,
    }


VIEWER = author(VIEWER_ID, "fixture_member", "Fixture Member")
MAYA = author(MAYA_ID, "maya_chen", "Maya Chen", True)
TOM = author(TOM_ID, "tom_runs", "Tom Whitfield")

ACTIVITIES = [
    {
        "id": ACTIVITY_STRENGTH,
        "name": "Strength training",
        "node_type": "subcategory",
        "slug": "strength-training",
        "is_active": True,
    },
    {
        "id": ACTIVITY_RUNNING,
        "name": "Running",
        "node_type": "subcategory",
        "slug": "running",
        "is_active": True,
    },
    {
        "id": ACTIVITY_CYCLING,
        "name": "Cycling",
        "node_type": "subcategory",
        "slug": "cycling",
        "is_active": True,
    },
    {
        "id": ACTIVITY_YOGA,
        "name": "Yoga",
        "node_type": "subcategory",
        "slug": "yoga",
        "is_active": True,
    },
]


def activity_node(activity_id, name, slug):
    return {"id": activity_id, "name": name, "node_type": "subcategory", "slug": slug}


STRENGTH_NODE = activity_node(ACTIVITY_STRENGTH, "Strength training", "strength-training")
RUNNING_NODE = activity_node(ACTIVITY_RUNNING, "Running", "running")
YOGA_NODE = activity_node(ACTIVITY_YOGA, "Yoga", "yoga")


def post_media(media_id, filename):
    return {
        "id": media_id,
        "content_type": "image/png",
        "width": 720,
        "height": 900,
        "duration_ms": None,
        "moderation_state": "approved",
        "url": f"{IMAGE_BASE}/{filename}",
        "variants": [],
    }


def feed_post(post_id, post_author, body, created_at, media=None, hashtags=None, counts=None):
    counts = counts or {"fire": 4, "strong": 2}
    return {
        "id": post_id,
        "author": post_author,
        "body": body,
        "visibility": "public",
        "media": media or [],
        "club_id": None,
        "crew_id": None,
        "event_id": None,
        "venue_id": None,
        "activity_node_id": None,
        "hashtags": hashtags or [],
        "reaction_counts": counts,
        "comment_count": 2,
        "shared_count": 0,
        "viewer_reacted": False,
        "viewer_saved": False,
        "created_at": created_at,
        "edited_at": None,
    }


POSTS = [
    feed_post(
        POST1_ID,
        MAYA,
        "Leg day done. Squats felt strong this morning — who is joining Thursday's session at Riverside Strength?",
        "2026-12-16T09:15:00Z",
        media=[post_media(MEDIA_POST_ID, "floor.png")],
        hashtags=["strength", "legday"],
        counts={"fire": 6, "strong": 3},
    ),
    feed_post(
        POST2_ID,
        VIEWER,
        "First week back in the gym after a break. Starting light and building up.",
        "2026-12-15T18:30:00Z",
        hashtags=["strength"],
        counts={"fire": 2, "strong": 1},
    ),
    feed_post(
        POST3_ID,
        TOM,
        "Canal path was quiet this morning. Easy 5K before work.",
        "2026-12-14T07:05:00Z",
        hashtags=["running"],
        counts={"fire": 3, "clap": 2},
    ),
]


def venue_payload():
    return {
        "id": VENUE_ID,
        "name": "Riverside Strength",
        "slug": "riverside-strength",
        "venue_type": "gym",
        "description": "A friendly strength gym on the south bank with free weights, racks and coached sessions.",
        "address_line_1": "12 Riverside Walk",
        "address_line_2": None,
        "city": "London",
        "region": "England",
        "postal_code": "SE1 9AB",
        "country_code": "GB",
        "latitude": 51.5055,
        "longitude": -0.0912,
        "contact_email": None,
        "contact_phone": None,
        "website_url": None,
        "verification_status": "verified",
        "claim_status": "claimed",
        "activities": [STRENGTH_NODE, YOGA_NODE],
        "distance_band": "under_2km",
        "is_favourite": False,
        "favourite_visibility": "private",
        "viewer_can_manage": False,
        "clubs": [{"id": CLUB_ID, "name": "Morning Strength Club", "slug": "morning-strength-club", "privacy_mode": "public", "member_count": 48}],
        "trainers": [],
        "upcoming_events": [],
        "community": {"active_checkin_count": 3, "recent_checkins": [], "recent_posts": [], "announcements": []},
        "announcements": [],
    }


def club_payload():
    return {
        "id": CLUB_ID,
        "name": "Morning Strength Club",
        "slug": "morning-strength-club",
        "description": "Early sessions, shared barbells and a standing coffee after Saturday training.",
        "avatar_url": None,
        "privacy_mode": "public",
        "member_count": 48,
        "activities": [STRENGTH_NODE],
        "operating_city": "London",
        "operating_country_code": "GB",
        "operating_area": "South Bank",
        "beginner_friendly": True,
        "all_abilities_welcome": True,
        "welcome_message": "Come as you are. We warm up together at 6:30am.",
        "contact_email": None,
        "website_url": None,
        "rules": {"version": 1, "body": "Be on time, share the racks, and respect the space."},
        "venues": [{"id": VENUE_ID, "name": "Riverside Strength", "city": "London", "slug": "riverside-strength"}],
        "trainers": [community_profile(MAYA_ID, "maya_chen", "Maya Chen", True)],
        "organiser": community_profile(MAYA_ID, "maya_chen", "Maya Chen", True),
        "viewer_membership": "active",
        "viewer_role": "member",
        "viewer_permissions": [],
        "created_at": CREATED,
        "updated_at": CREATED,
    }


def crew_payload():
    return {
        "id": CREW_ID,
        "name": "Canal Run Crew",
        "description": "Easy-paced runs along the canal, every Tuesday and Sunday.",
        "activity_node_id": ACTIVITY_RUNNING,
        "activity_name": "Running",
        "club_id": None,
        "member_count": 12,
        "join_policy": "open",
        "welcome_message": "No pace targets. We regroup at every bridge.",
        "beginner_friendly": True,
        "all_abilities_welcome": True,
        "viewer_status": "none",
        "viewer_role": None,
        "created_by": TOM_ID,
        "event_count": 2,
        "members": [],
        "availability": [],
        "created_at": CREATED,
    }


def event_payload():
    return {
        "id": EVENT_ID,
        "series_id": None,
        "title": "Canal 5K Easy Run",
        "description": "An easy 5K along the canal path, open to every pace. We regroup at the halfway bridge.",
        "activity_node_id": ACTIVITY_RUNNING,
        "activity": {"id": ACTIVITY_RUNNING, "name": "Running", "slug": "running"},
        "organiser": event_profile(MAYA_ID, "maya_chen", "Maya Chen", True),
        "organiser_contact_note": None,
        "club_id": CLUB_ID,
        "club": {"id": CLUB_ID, "name": "Morning Strength Club", "slug": "morning-strength-club", "privacy_mode": "public"},
        "crew_id": None,
        "crew": None,
        "venue": {
            "id": VENUE_ID,
            "name": "Riverside Strength",
            "slug": "riverside-strength",
            "venue_type": "gym",
            "city": "London",
            "region": "England",
            "country_code": "GB",
            "latitude": 51.5055,
            "longitude": -0.0912,
            "verification_status": "verified",
        },
        "meeting_point": None,
        "starts_at": "2027-01-16T09:00:00Z",
        "ends_at": "2027-01-16T10:00:00Z",
        "timezone": "Europe/London",
        "local_start_time": "09:00",
        "duration_minutes": 60,
        "capacity": 20,
        "waitlist_enabled": True,
        "going_count": 8,
        "waitlist_count": 0,
        "visibility": "public",
        "join_policy": "open",
        "status": "scheduled",
        "is_open_invite": True,
        "is_paid": False,
        "price": None,
        "level": "all",
        "intensity": "easy",
        "equipment": None,
        "accessibility_notes": None,
        "accessibility_verified": False,
        "cancellation_policy": None,
        "recap": None,
        "allow_maybe": True,
        "attendance_confirmation_required": False,
        "beginner_friendly": True,
        "all_abilities_welcome": True,
        "welcome_message": "Bring a light jacket and a head torch.",
        "emergency_contact_note": None,
        "viewer_rsvp_state": "none",
        "viewer_waitlist_position": None,
        "viewer_attendance_state": None,
        "cancelled_at": None,
        "cancelled_reason": None,
        "created_at": CREATED,
        "updated_at": CREATED,
    }


def trainer_payload():
    return {
        "user_id": MAYA_ID,
        "username": "maya_chen",
        "display_name": "Maya Chen",
        "professional_name": "Coach Maya Chen",
        "headline": "Strength coach · Riverside",
        "bio": "Eight years coaching barbell basics, returning lifters and small-group strength sessions.",
        "status": "verified",
        "status_reason": None,
        "verified": True,
        "verified_at": CREATED,
        "verified_until": "2027-12-01T00:00:00Z",
        "verification_expired": False,
        "experience_years": 8,
        "operating_city": "London",
        "operating_country_code": "GB",
        "business_name": "Riverside Barbell",
        "business_email": None,
        "business_phone": None,
        "operating_areas": ["South Bank", "London Bridge"],
        "avatar_url": None,
        "specialities": [activity_node(ACTIVITY_STRENGTH, "Strength training", "strength-training")],
        "qualifications": [
            {
                "id": QUALIFICATION_ID,
                "title": "Level 3 Personal Trainer",
                "issuer": "CIMSPA",
                "status": "verified",
                "expires_at": "2028-01-01T00:00:00Z",
            }
        ],
        "services": [
            {
                "id": SERVICE_ID,
                "trainer_id": MAYA_ID,
                "kind": "one_to_one",
                "title": "1:1 strength session",
                "description": "A 60-minute coached session built around your current programme.",
                "duration_minutes": 60,
                "capacity": 1,
                "price": {"amount_minor": 4500, "currency": "GBP"},
                "purchase_rail": "stripe",
                "cancellation_policy": "Free rescheduling up to 24 hours before.",
                "beginner_friendly": True,
                "experience_level": "any",
                "training_environment": "gym",
                "photo_url": None,
                "is_active": True,
                "activity": activity_node(ACTIVITY_STRENGTH, "Strength training", "strength-training"),
            }
        ],
        "upcoming_sessions": [],
        "reviews": {"count": 12, "average": 4.9},
    }


def profile_payload():
    return {
        "user_id": VIEWER_ID,
        "username": "fixture_member",
        "display_name": "Fixture Member",
        "bio": "Returning to strength training and exploring the city's running routes.",
        "city": "London",
        "region": "England",
        "country_code": "GB",
        "timezone": "Europe/London",
        "sections": {
            "clubs": 1,
            "crews": 2,
            "connections": 12,
            "posts": 3,
            "upcoming_activities": 2,
            "completed_community_events": 4,
        },
        "avatar_url": None,
    }


def privacy_payload():
    return {
        "profile_visibility": "connections",
        "discoverable": True,
        "follower_approval_required": False,
        "messaging_policy": "requests",
        "availability_visibility": "connections",
        "checkin_visibility": "connections",
        "presence_visibility": "connections",
        "matching_opt_out": False,
        "routine_learning_enabled": True,
    }


def training_preferences():
    return {
        "intensity": "moderate",
        "environment": ["gym", "outdoors"],
        "group_size_preference": "small",
        "social_intent": "friends",
        "frequency": "three_times",
        "partner_preference": "any",
        "community_preference": "local",
    }


def notification_preferences():
    return {
        "categories": [
            {"category": "follows", "push": True, "email": False, "in_app": True, "frequency": "instant"},
            {"category": "messages", "push": True, "email": False, "in_app": True, "frequency": "instant"},
            {"category": "events", "push": True, "email": True, "in_app": True, "frequency": "instant"},
        ],
        "quiet_hours": {
            "enabled": False,
            "start_local_time": "22:00",
            "end_local_time": "07:00",
            "timezone": "Europe/London",
        },
        "push_preview": True,
    }


def conversation_payload(archived=False):
    if archived:
        return []
    return [
        {
            "id": CONVERSATION_ID,
            "kind": "direct",
            "title": None,
            "description": None,
            "avatar_url": None,
            "members": [
                community_profile(VIEWER_ID, "fixture_member", "Fixture Member"),
                community_profile(MAYA_ID, "maya_chen", "Maya Chen", True),
            ],
            "member_count": 2,
            "unread_count": 1,
            "last_message_seq": 4,
            "last_read_seq": 3,
            "last_message_preview": "See you at the Thursday session!",
            "muted_until": None,
            "notification_level": "all",
            "archived": False,
            "is_organiser_only": False,
            "created_at": "2026-12-10T12:00:00Z",
            "updated_at": "2026-12-16T10:05:00Z",
            "viewer_role": "member",
            "viewer": VIEWER_ID,
        }
    ]


def messages_payload():
    return {
        "data": [
            {
                "id": MESSAGE_ID,
                "conversation_id": CONVERSATION_ID,
                "seq": 4,
                "client_message_id": "fixture-message-4",
                "sender": community_profile(MAYA_ID, "maya_chen", "Maya Chen", True),
                "kind": "text",
                "body": "See you at the Thursday session!",
                "attachments": [],
                "reactions": [],
                "reply_to_id": None,
                "moderation_state": "approved",
                "created_at": "2026-12-16T10:05:00Z",
                "edited_at": None,
                "deleted_at": None,
            }
        ],
        "page": CURSOR_END,
    }


def token_bundle():
    now = int(datetime.now(timezone.utc).timestamp())

    def b64url(raw_bytes: bytes) -> str:
        return base64.urlsafe_b64encode(raw_bytes).rstrip(b"=").decode("ascii")

    header = b64url(json.dumps({"alg": "none", "typ": "JWT"}, separators=(",", ":")).encode())
    payload = b64url(
        json.dumps(
            {
                "sub": VIEWER_ID,
                "iat": now,
                "exp": now + 3600,
                "email": PASSWORD_EMAIL,
                "email_verified": True,
                "role": "authenticated",
            },
            separators=(",", ":"),
        ).encode()
    )
    return {
        # Three non-empty parts: Swift's String.split omits empty slices, so a
        # trailing dot would leave two parts and the app would reject the token.
        "access_token": f"{header}.{payload}.fixture-signature",
        "refresh_token": "fixture-refresh-token",
        "token_type": "Bearer",
        "expires_in": 3600,
        "session_id": SESSION_ID,
        "device_id": DEVICE_ID,
        "email_verified": True,
    }


# --- Generated fixture images -----------------------------------------------


def make_png(width: int, height: int, seed: int) -> bytes:
    """A small abstract editorial-toned image, generated with the stdlib only."""
    rows = []
    for y in range(height):
        row = bytearray([0])
        for x in range(width):
            stripe = (x + y * 2 + seed * 37) % 173 < 3
            glow = (x * 7 + y * 3 + seed * 53) % 251
            if stripe:
                pixel = (205, 178, 138)
            else:
                base = 24 + int(28 * y / height) + int(18 * x / width)
                pixel = (
                    min(255, base + 10 + seed * 4),
                    min(255, base - 2),
                    max(0, base - 8 + glow // 25),
                )
            row += bytes(pixel)
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


IMAGES = {
    "floor.png": make_png(360, 450, 1),
    "moment.png": make_png(360, 480, 2),
}


# --- HTTP handler -----------------------------------------------------------


class FixtureHandler(BaseHTTPRequestHandler):
    server_version = "SwoloFixture/1.0"

    def log_message(self, fmt, *args):  # noqa: A002 - stdlib signature
        return

    def _log(self, message: str) -> None:
        print(message, flush=True)

    def _send(self, status: int, payload=None, content_type="application/json") -> None:
        if status == 204 or payload is None:
            self.send_response(status)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if isinstance(payload, (bytes, bytearray)):
            body = bytes(payload)
        else:
            body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _problem(self, status: int, title: str, detail: str) -> None:
        self._send(
            status,
            {"type": "about:blank", "title": title, "status": status, "detail": detail, "code": "fixture_not_found"},
        )

    def do_GET(self):
        self._handle("GET")

    def do_POST(self):
        self._handle("POST")

    def do_PUT(self):
        self._handle("PUT")

    def do_PATCH(self):
        self._handle("PATCH")

    def do_DELETE(self):
        self._handle("DELETE")

    def _handle(self, method: str) -> None:
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        query = parse_qs(parsed.query)
        length = int(self.headers.get("Content-Length") or 0)
        if length:
            self.rfile.read(length)
        self._log(f"REQ {method} {parsed.path}{('?' + parsed.query) if parsed.query else ''}")
        try:
            self._route(method, path, query)
        except BrokenPipeError:
            pass
        except Exception as exc:  # noqa: BLE001 - the fixture reports, never crashes silently
            self._log(f"ERROR {method} {path}: {exc!r}")
            self._problem(500, "Fixture error", str(exc))

    def _route(self, method: str, path: str, query: dict) -> None:
        if path == "/__fixture/health":
            self._send(200, {"status": "ok", "fixture": "swolo-mobile-preview"})
            return

        if path.startswith("/fixture/images/"):
            name = path.rsplit("/", 1)[-1]
            if name in IMAGES:
                self._send(200, IMAGES[name], "image/png")
            else:
                self._unmatched(method, path)
            return

        # ---- Auth ----------------------------------------------------------
        if method == "POST" and path in (
            "/v1/auth/login",
            "/v1/auth/refresh",
            "/v1/auth/apple",
            "/v1/auth/google",
        ):
            self._send(200, token_bundle())
            return
        if method == "POST" and path == "/v1/auth/register":
            self._send(201, token_bundle())
            return
        if method == "POST" and path in (
            "/v1/auth/logout",
            "/v1/auth/reset-password",
            "/v1/auth/verify-email",
            "/v1/auth/resend-verification",
        ):
            self._send(204)
            return
        if method == "POST" and path == "/v1/auth/forgot-password":
            self._send(202, {"status": "accepted"})
            return

        # ---- Account -------------------------------------------------------
        if method == "GET" and path == "/v1/me":
            self._send(
                200,
                {
                    "user_id": VIEWER_ID,
                    "email": PASSWORD_EMAIL,
                    "profile": {
                        "user_id": VIEWER_ID,
                        "username": "fixture_member",
                        "display_name": "Fixture Member",
                        "avatar_url": None,
                        "verified_professional": False,
                    },
                    "email_verified": True,
                    "onboarding_complete": True,
                    "account_status": "active",
                    "created_at": CREATED,
                },
            )
            return
        if path == "/v1/me/profile":
            self._send(200, profile_payload())
            return
        if path.startswith("/v1/profiles/"):
            self._send(200, profile_payload())
            return
        if path == "/v1/me/privacy":
            self._send(200, privacy_payload())
            return
        if path == "/v1/me/preferences":
            self._send(200, training_preferences())
            return
        if path == "/v1/me/activities":
            self._send(
                200,
                {"data": [{"activity_node_id": ACTIVITY_STRENGTH, "experience_level": "intermediate", "is_favourite": True}]},
            )
            return
        if path == "/v1/taxonomy":
            self._send(200, {"data": ACTIVITIES})
            return
        if method == "GET" and path == "/v1/me/sessions":
            self._send(
                200,
                {
                    "data": [
                        {
                            "id": SESSION_ID,
                            "platform": "ios",
                            "app_version": "0.1.0 (debug preview)",
                            "created_at": CREATED,
                            "last_used_at": "2026-12-16T10:00:00Z",
                            "current": True,
                        }
                    ]
                },
            )
            return
        if method == "DELETE" and path.startswith("/v1/me/sessions/"):
            self._send(204)
            return
        if method == "GET" and path == "/v1/me/consents":
            self._send(
                200,
                {
                    "data": [
                        {"consent_type": "terms", "version": "2026-01", "granted": True},
                        {"consent_type": "privacy", "version": "2026-01", "granted": True},
                        {"consent_type": "health_data", "version": "2026-01", "granted": False},
                    ]
                },
            )
            return
        if method in ("POST", "PUT", "PATCH") and path == "/v1/me/consents":
            self._send(
                200,
                {
                    "data": [
                        {"consent_type": "terms", "version": "2026-01", "granted": True},
                        {"consent_type": "privacy", "version": "2026-01", "granted": True},
                        {"consent_type": "health_data", "version": "2026-01", "granted": True},
                    ]
                },
            )
            return
        if path == "/v1/notifications/preferences":
            self._send(200, notification_preferences())
            return
        if method == "POST" and path == "/v1/devices":
            self._send(201, {"id": DEVICE_ID, "platform": "ios"})
            return
        if method == "GET" and path == "/v1/config":
            self._send(200, {"maintenance": False, "flags": {}, "min_supported_version": "0.1.0"})
            return

        # ---- Feed ----------------------------------------------------------
        if method == "GET" and (path.startswith("/v1/feed/") or path == "/v1/content/saved"):
            self._send(200, {"data": POSTS if path != "/v1/content/saved" else [], "page": CURSOR_END})
            return

        # ---- Moments -------------------------------------------------------
        if method == "GET" and path == "/v1/moments":
            self._send(
                200,
                {
                    "data": [
                        {
                            "id": MOMENT_ID,
                            "author": author(MAYA_ID, "maya_chen", "Maya Chen", True),
                            "prompt_id": PROMPT_ID,
                            "club_id": CLUB_ID,
                            "caption": "Finished the 6am session with the club. Coffee after?",
                            "capture_mode": "rear",
                            "visibility": "followers",
                            "media": [
                                {
                                    "id": MEDIA_MOMENT_ID,
                                    "lens": "rear",
                                    "content_type": "image/png",
                                    "width": 720,
                                    "height": 960,
                                    "duration_ms": None,
                                    "url": f"{IMAGE_BASE}/moment.png",
                                }
                            ],
                            "reaction_count": 5,
                            "comment_count": 1,
                            "viewer_reacted": False,
                            "captured_at": "2026-12-16T06:45:00Z",
                            "created_at": "2026-12-16T06:46:00Z",
                        }
                    ],
                    "page": CURSOR_END,
                },
            )
            return
        if method == "GET" and path == "/v1/moments/prompt":
            self._send(
                200,
                {
                    "data": {
                        "id": PROMPT_ID,
                        "text": "Show us where you trained today.",
                        "active_from": "2026-12-15T00:00:00Z",
                        "active_to": "2026-12-22T00:00:00Z",
                        "audience": "all",
                    }
                },
            )
            return
        if method == "GET" and path.startswith("/v1/moments/") and path.endswith("/comments"):
            self._send(200, {"data": []})
            return

        # ---- Messages ------------------------------------------------------
        if method == "GET" and path == "/v1/conversations":
            archived = query.get("archived", ["false"])[0].lower() == "true"
            self._send(200, {"data": conversation_payload(archived), "page": CURSOR_END})
            return
        if method == "GET" and path.startswith("/v1/conversations/") and path.endswith("/messages"):
            self._send(200, messages_payload())
            return
        if method == "GET" and path == "/v1/message-requests":
            self._send(200, {"data": []})
            return
        if method == "GET" and path == "/v1/conversation-invites":
            self._send(200, {"data": []})
            return

        # ---- Discover ------------------------------------------------------
        if method == "GET" and path == "/v1/recommendations/people":
            self._send(
                200,
                {
                    "data": [
                        {
                            "id": REC_MAYA_ID,
                            "profile": community_profile(MAYA_ID, "maya_chen", "Maya Chen", True),
                            "score": 0.92,
                            "reasons": ["Both train strength training", "Both train near London"],
                            "factors": {"activity_overlap": 0.9, "distance": 0.8},
                            "viewer_following": False,
                            "viewer_follow_pending": False,
                        },
                        {
                            "id": REC_TOM_ID,
                            "profile": community_profile(TOM_ID, "tom_runs", "Tom Whitfield"),
                            "score": 0.81,
                            "reasons": ["Both train near London", "Similar weekly rhythm"],
                            "factors": {"activity_overlap": 0.6, "distance": 0.9},
                            "viewer_following": False,
                            "viewer_follow_pending": False,
                        },
                    ],
                    "page": CURSOR_END,
                },
            )
            return
        if method == "GET" and path == "/v1/recommendations/groups":
            self._send(200, {"data": []})
            return
        if method == "GET" and path == "/v1/me/routine":
            self._send(
                200,
                {
                    "enabled": True,
                    "matching_enabled": True,
                    "visibility": "connections",
                    "sample_threshold": 5,
                    "data": [],
                },
            )
            return
        if method == "GET" and path == "/v1/me/location":
            self._send(
                200,
                {
                    "city": "London",
                    "region": "England",
                    "country_code": "GB",
                    "source": "manual",
                    "accuracy_metres": None,
                    "has_coordinates": False,
                    "updated_at": "2026-12-15T12:00:00Z",
                },
            )
            return
        if method == "GET" and path == "/v1/me/availability":
            self._send(200, {"data": []})
            return
        if method == "GET" and path in ("/v1/me/follow-requests",):
            self._send(200, {"data": []})
            return
        if method == "GET" and path in ("/v1/me/connection-requests", "/v1/me/invitations"):
            self._send(200, {"data": [], "page": CURSOR_END})
            return
        if method == "GET" and path == "/v1/search":
            self._send(200, {"data": [], "page": CURSOR_END})
            return

        # ---- Venues & check-ins -------------------------------------------
        if method == "GET" and path == "/v1/venues":
            venue = venue_payload()
            page = {"next_cursor": None, "has_more": False, "limit": 20}
            markers = [
                {
                    "kind": "venue",
                    "id": VENUE_ID,
                    "name": venue["name"],
                    "latitude": venue["latitude"],
                    "longitude": venue["longitude"],
                    "venue_id": VENUE_ID,
                    "venue_name": venue["name"],
                    "starts_at": None,
                }
            ]
            self._send(200, {"data": [venue], "page": page, "markers": markers})
            return
        if method == "GET" and path.startswith("/v1/venues/"):
            self._send(200, venue_payload())
            return
        if method == "GET" and path == "/v1/me/favourite-venues":
            self._send(200, {"data": []})
            return
        if method == "PUT" and path == "/v1/me/favourite-venues":
            self._send(204)
            return
        if method == "GET" and path == "/v1/checkins/me":
            self._send(
                200,
                {
                    "data": [
                        {
                            "id": CHECKIN_ID,
                            "venue": {"id": VENUE_ID, "name": "Riverside Strength"},
                            "visibility": "connections",
                            "verification": "proximity",
                            "note": "Morning session at Riverside Strength",
                            "active": False,
                            "created_at": "2026-12-10T07:00:00Z",
                            "expires_at": "2026-12-10T09:00:00Z",
                            "ended_at": "2026-12-10T08:30:00Z",
                            "ended_reason": "manual",
                            "proximity_distance_m": 40,
                        }
                    ]
                },
            )
            return
        if method == "GET" and path in ("/v1/me/active-status", "/v1/checkins/me/active-status"):
            self._send(200, {"data": None})
            return

        # ---- Communities ---------------------------------------------------
        if method == "GET" and path == "/v1/clubs":
            self._send(200, {"data": [club_payload()], "page": CURSOR_END})
            return
        if method == "GET" and path.startswith("/v1/clubs/"):
            self._send(200, club_payload())
            return
        if method == "GET" and path == "/v1/crews":
            self._send(200, {"data": [crew_payload()], "page": CURSOR_END})
            return
        if method == "GET" and path.startswith("/v1/crews/"):
            self._send(200, crew_payload())
            return
        if method == "GET" and path == "/v1/me/club-invitations":
            self._send(200, {"data": []})
            return
        if method == "GET" and path == "/v1/me/crew-invitations":
            self._send(200, {"data": []})
            return

        # ---- Events --------------------------------------------------------
        if method == "GET" and path == "/v1/events":
            self._send(200, {"data": [event_payload()], "page": CURSOR_END})
            return
        if method == "GET" and path.startswith("/v1/events/"):
            self._send(200, event_payload())
            return

        # ---- Trainers ------------------------------------------------------
        if method == "GET" and path == "/v1/trainers":
            self._send(200, {"data": [trainer_payload()], "page": CURSOR_END})
            return
        if method == "GET" and path.startswith("/v1/trainers/"):
            self._send(200, trainer_payload())
            return
        if method == "GET" and path == "/v1/professional/me":
            self._problem(404, "Not found", "No professional profile for this fixture member.")
            return

        self._unmatched(method, path)

    def _unmatched(self, method: str, path: str) -> None:
        self._log(f"UNMATCHED {method} {path}")
        self._problem(404, "Not found", f"The fixture has no handler for {method} {path}.")


def main() -> int:
    parser = argparse.ArgumentParser(description="Deterministic test-only SWOLO API fixture")
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=3000)
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), FixtureHandler)
    print(f"fake SWOLO API fixture listening on http://localhost:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
