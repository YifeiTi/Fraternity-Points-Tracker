"""Seed fictional records through the approved HTTP API, never directly into tables.

Defaults to a redacted dry run. Use --apply only after implementing the backend
and providing existing test-account identities/tokens through environment variables.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timedelta, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler


class SeedError(Exception):
    pass


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # Do not forward bearer credentials to a redirected destination.
        return None


class Client:
    def __init__(self, base_url: str, opener=None):
        parsed = urlsplit(base_url)
        if parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment:
            raise SeedError("API_BASE_URL must be an HTTP(S) URL without credentials, query, or fragment")
        if parsed.scheme == "http" and parsed.hostname not in ("localhost", "127.0.0.1", "::1"):
            raise SeedError("Remote API URLs must use HTTPS")
        self.base_url = base_url.rstrip("/")
        self.opener = opener or build_opener(NoRedirects())

    def request(self, method: str, path: str, token: str | None = None, body=None):
        headers = {"Accept": "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        payload = None
        if body is not None:
            payload = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        request = Request(self.base_url + path, data=payload, headers=headers, method=method)
        try:
            with self.opener.open(request, timeout=15) as response:
                return json.load(response)
        except HTTPError as exc:
            if exc.code == 501:
                raise SeedError("Backend still returns 501: complete TODO(yifei) auth/persistence before seeding") from None
            # Do not print response bodies; upstream systems may echo credentials.
            raise SeedError(f"{method} {path} failed with HTTP {exc.code}; no automatic retry was attempted") from None
        except (URLError, TimeoutError, OSError, ValueError):
            raise SeedError(f"{method} {path} failed or returned invalid JSON; inspect the backend before retrying") from None


def fixtures():
    return [
        {"display_name": "Demo Avery", "identity_env": "SEED_IDENTITY_1", "token_env": "SEED_MEMBER_1_TOKEN", "email_env": "SEED_MEMBER_1_EMAIL"},
        {"display_name": "Demo Blake", "identity_env": "SEED_IDENTITY_2", "token_env": "SEED_MEMBER_2_TOKEN", "email_env": "SEED_MEMBER_2_EMAIL"},
        {"display_name": "Demo Cameron", "identity_env": "SEED_IDENTITY_3", "token_env": "SEED_MEMBER_3_TOKEN", "email_env": "SEED_MEMBER_3_EMAIL"},
    ]


def dry_run():
    print("DRY RUN: no HTTP requests. Token values, identity references, and email addresses are never printed.")
    print("GET /health; GET /events (officer preflight)")
    for index, item in enumerate(fixtures(), 1):
        print(f"POST /members: {item['display_name']} (identity from {item['identity_env']}, email from {item['email_env']})")
        print(f"GET /members/me/points: verify member {index} using {item['token_env']}")
    print("POST /events: Demo service project (capacity 2)")
    print("POST /events: Demo chapter meeting (capacity 2)")
    print("POST /events/{service_event_id}/attendance: officer records the first 2 members; one point each")
    print("GET /members/me/points: verify one attendance point for each attendee and none for the third member")


def apply_seed(client: Client, environ=os.environ):
    required = ["SEED_OFFICER_TOKEN", *[key for item in fixtures() for key in (item["identity_env"], item["token_env"], item["email_env"])]]
    missing = [name for name in required if not environ.get(name, "").strip()]
    if missing:
        raise SeedError("Set environment variables: " + ", ".join(missing))
    identities = [environ[item["identity_env"]] for item in fixtures()]
    if len(set(identities)) != len(identities):
        raise SeedError("Each fake member needs a distinct existing test-account identity")
    emails = [environ[item["email_env"]].strip() for item in fixtures()]
    if len({email.casefold() for email in emails}) != len(emails):
        raise SeedError("Each fake member needs a distinct email address for SNS promotion filters")
    officer = environ["SEED_OFFICER_TOKEN"]
    client.request("GET", "/health")
    client.request("GET", "/events", officer)  # Fail before writes while the backend is stubbed.
    members = []
    starting_points = {}
    for item in fixtures():
        created = client.request("POST", "/members", officer, {
            "display_name": item["display_name"],
            "identity_reference": environ[item["identity_env"]],
            "email": environ[item["email_env"]].strip(),
        })
        member_id = created["member_id"]
        token = environ[item["token_env"]]
        points = client.request("GET", "/members/me/points", token)
        if points["member_id"] != member_id:
            raise SeedError("A supplied member token maps to a different member; stopping before attendance")
        starting_points[member_id] = points["total_points"]
        members.append((member_id, token))
        print(f"Created fictional member {item['display_name']}")
    starts_at = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
    service = client.request("POST", "/events", officer, {"name": "Demo service project", "starts_at": starts_at, "capacity": 2})
    client.request("POST", "/events", officer, {"name": "Demo chapter meeting", "starts_at": starts_at, "capacity": 2})
    event_id = service["event_id"]
    event_path = "/events/" + quote(event_id, safe="")
    attendee_ids = [member_id for member_id, _ in members[:2]]
    recorded = client.request("POST", event_path + "/attendance", officer, {"member_ids": attendee_ids})
    if len(recorded) != len(attendee_ids) or {row["member_id"] for row in recorded} != set(attendee_ids) or any(row["event_id"] != event_id for row in recorded):
        raise SeedError("Unexpected attendance response; inspect the backend before continuing")
    for member_id, token in members:
        points = client.request("GET", "/members/me/points", token)
        expected = starting_points[member_id] + (1 if member_id in attendee_ids else 0)
        if points["member_id"] != member_id or points["total_points"] != expected:
            raise SeedError("Attendance did not produce the expected member points; inspect the backend before continuing")
    print("Seed complete: 3 members, 2 events, and 2 attendance records worth one point each.")


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Write to the API using environment-supplied test-account credentials")
    parser.add_argument("--base-url", default=os.environ.get("API_BASE_URL", "http://localhost:8000"))
    args = parser.parse_args(argv)
    if not args.apply:
        dry_run()
        return 0
    try:
        apply_seed(Client(args.base_url))
    except (SeedError, KeyError, TypeError) as exc:
        print(str(exc) if isinstance(exc, SeedError) else "Unexpected API response shape; inspect the backend contract", file=sys.stderr)
        print("Earlier writes may have succeeded. Inspect the test environment before rerunning; this script does not retry or roll back.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
