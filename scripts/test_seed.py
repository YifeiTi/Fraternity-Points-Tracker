import importlib.util
from pathlib import Path
import pytest

spec = importlib.util.spec_from_file_location("seed", Path(__file__).with_name("seed.py"))
seed = importlib.util.module_from_spec(spec)
spec.loader.exec_module(seed)


def credentials():
    return {"SEED_OFFICER_TOKEN": "test-officer", **{f"SEED_IDENTITY_{i}": f"test-identity-{i}" for i in range(1, 4)}, **{f"SEED_MEMBER_{i}_TOKEN": f"test-member-{i}" for i in range(1, 4)}}


def test_dry_run_never_constructs_http_client(monkeypatch, capsys):
    def forbidden(*args, **kwargs):
        pytest.fail("Dry run must not contact the API")
    monkeypatch.setattr(seed, "Client", forbidden)
    assert seed.main([]) == 0
    assert "DRY RUN" in capsys.readouterr().out


def test_seed_joins_as_members_and_records_attendance_as_officer():
    calls = []
    class FakeClient:
        def request(self, method, path, token=None, body=None):
            calls.append((method, path, token, body))
            if path == "/members":
                return {"member_id": "member-" + body["identity_reference"].split("-")[-1]}
            if path == "/members/me/points":
                return {"member_id": "member-" + token.split("-")[-1], "total_points": 0}
            if path == "/events" and method == "POST":
                return {"event_id": "event-seed"}
            if path.endswith("/join"):
                return {"status": "waitlisted" if token.endswith("3") else "registered"}
            return {}
    seed.apply_seed(FakeClient(), credentials())
    joins = [call for call in calls if call[1].endswith("/join")]
    assert [call[2] for call in joins] == ["test-member-1", "test-member-2", "test-member-3"]
    attendance = [call for call in calls if call[1].endswith("/attendance")]
    assert len(attendance) == 2 and all(call[2] == "test-officer" for call in attendance)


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
