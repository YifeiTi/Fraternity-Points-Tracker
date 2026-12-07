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


def test_seed_checks_in_as_members_with_no_officer_confirmation():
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
            if path.endswith("/check-in"):
                assert body["check_in_code"] == next(call[3]["check_in_code"] for call in calls if call[0] == "POST" and call[1] == "/events")
                assert "member_id" not in body
                return {"member_id": "member-" + token.split("-")[-1], "event_id": "event-seed"}
            return {}
    seed.apply_seed(FakeClient(), credentials())
    check_ins = [call for call in calls if call[1].endswith("/check-in")]
    assert [call[2] for call in check_ins] == ["test-member-1", "test-member-2"]
    assert not any(call[1].endswith(("/join", "/leave", "/attendance")) for call in calls)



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
