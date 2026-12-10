import importlib.util
from pathlib import Path
import pytest

spec = importlib.util.spec_from_file_location("seed", Path(__file__).with_name("seed.py"))
seed = importlib.util.module_from_spec(spec)
spec.loader.exec_module(seed)


def credentials():
    return {
        "SEED_OFFICER_TOKEN": "test-officer",
        **{f"SEED_IDENTITY_{i}": f"test-identity-{i}" for i in range(1, 4)},
        **{f"SEED_MEMBER_{i}_TOKEN": f"test-member-{i}" for i in range(1, 4)},
        **{f"SEED_MEMBER_{i}_EMAIL": f"member-{i}@example.invalid" for i in range(1, 4)},
    }


def test_dry_run_never_constructs_http_client(monkeypatch, capsys):
    def forbidden(*args, **kwargs):
        pytest.fail("Dry run must not contact the API")
    monkeypatch.setattr(seed, "Client", forbidden)
    assert seed.main([]) == 0
    output = capsys.readouterr().out
    assert "DRY RUN" in output
    assert "one point each" in output
    assert "POST /members/{member_id}/points" not in output


def test_seed_records_selected_members_using_officer_token():
    calls = []
    class FakeClient:
        def __init__(self):
            self.attendees = set()

        def request(self, method, path, token=None, body=None):
            calls.append((method, path, token, body))
            if path == "/members":
                return {"member_id": "member-" + body["identity_reference"].split("-")[-1]}
            if path == "/members/me/points":
                member_id = "member-" + token.split("-")[-1]
                return {"member_id": member_id, "total_points": int(member_id in self.attendees)}
            if path == "/events" and method == "POST":
                return {"event_id": "event-seed"}
            if path.endswith("/attendance"):
                self.attendees.update(body["member_ids"])
                return [{"member_id": member_id, "event_id": "event-seed"} for member_id in body["member_ids"]]
            return {}
    seed.apply_seed(FakeClient(), credentials())
    attendance = [call for call in calls if call[1].endswith("/attendance")]
    assert attendance == [("POST", "/events/event-seed/attendance", "test-officer", {"member_ids": ["member-1", "member-2"]})]
    assert not any(call[1].endswith(("/join", "/leave", "/check-in")) for call in calls)
    assert not any(call[0] == "POST" and call[1].endswith("/points") for call in calls)
    assert [call[2] for call in calls if call[1] == "/members/me/points"] == ["test-member-1", "test-member-2", "test-member-3"] * 2
    assert all("check_in_code" not in call[3] for call in calls if call[0] == "POST" and call[1] == "/events")
    assert all(call[3]["capacity"] == 2 for call in calls if call[0] == "POST" and call[1] == "/events")
    assert [call[3]["email"] for call in calls if call[0] == "POST" and call[1] == "/members"] == [
        "member-1@example.invalid", "member-2@example.invalid", "member-3@example.invalid",
    ]


@pytest.mark.parametrize("index,email", [(1, None), (2, ""), (3, "   ")])
def test_missing_member_email_stops_before_requests(index, email):
    environ = credentials()
    name = f"SEED_MEMBER_{index}_EMAIL"
    if email is None:
        environ.pop(name)
    else:
        environ[name] = email

    class NoRequests:
        def request(self, *args, **kwargs):
            pytest.fail("Incomplete email configuration must stop before API requests")

    with pytest.raises(seed.SeedError, match=name):
        seed.apply_seed(NoRequests(), environ)


def test_duplicate_member_email_stops_before_requests():
    environ = credentials()
    environ["SEED_MEMBER_2_EMAIL"] = environ["SEED_MEMBER_1_EMAIL"].upper()

    class NoRequests:
        def request(self, *args, **kwargs):
            pytest.fail("Shared SNS email endpoints must be rejected before API requests")

    with pytest.raises(seed.SeedError, match="distinct email"):
        seed.apply_seed(NoRequests(), environ)


def test_seed_rejects_attendance_that_does_not_produce_one_point():
    class MissingPointsClient:
        def request(self, method, path, token=None, body=None):
            if path == "/members":
                return {"member_id": "member-" + body["identity_reference"].split("-")[-1]}
            if path == "/members/me/points":
                return {"member_id": "member-" + token.split("-")[-1], "total_points": 0}
            if path == "/events" and method == "POST":
                return {"event_id": "event-seed"}
            if path.endswith("/attendance"):
                return [{"member_id": member_id, "event_id": "event-seed"} for member_id in body["member_ids"]]
            return {}

    with pytest.raises(seed.SeedError, match="expected member points"):
        seed.apply_seed(MissingPointsClient(), credentials())



def test_stubbed_backend_stops_before_writes():
    class StubClient:
        def request(self, method, path, token=None, body=None):
            assert method == "GET"
            if path == "/events":
                raise seed.SeedError("Backend still returns 501")
            return {"status": "ok"}
    with pytest.raises(seed.SeedError, match="501"):
        seed.apply_seed(StubClient(), credentials())


def test_remote_plain_http_rejected():
    with pytest.raises(seed.SeedError, match="HTTPS"):
        seed.Client("http://example.com")
