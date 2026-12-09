import boto3
import pytest
from botocore.stub import Stubber
from fastapi.testclient import TestClient

from backend.auth import resolve_member
from backend.errors import APIError
from backend.main import create_app
from backend.settings import Settings


SETTINGS = Settings(
    aws_region="us-east-1", members_table_name="test-members",
    cognito_user_pool_id="us-east-1_test", cognito_app_client_id="test-client",
)
PARAMS = {
    "TableName": "test-members", "Key": {"member_id": {"S": "verified-sub"}},
    "ConsistentRead": True, "ProjectionExpression": "member_id, #role, active",
    "ExpressionAttributeNames": {"#role": "role"},
}
ACTIVE_OFFICER = {
    "member_id": {"S": "verified-sub"}, "role": {"S": "officer"}, "active": {"BOOL": True},
}


@pytest.fixture
def stub(monkeypatch):
    client = boto3.client(
        "dynamodb", region_name="us-east-1",
        aws_access_key_id="localonly", aws_secret_access_key="localonly",
    )
    monkeypatch.setattr("backend.auth._dynamodb_client", lambda region, endpoint: client)
    with Stubber(client) as stubber:
        yield stubber
        stubber.assert_no_pending_responses()


def test_current_record_is_read_on_every_request(stub):
    stub.add_response("get_item", {"Item": ACTIVE_OFFICER}, PARAMS)
    stub.add_response("get_item", {"Item": {**ACTIVE_OFFICER, "active": {"BOOL": False}}}, PARAMS)
    assert resolve_member("verified-sub", SETTINGS).active is True
    assert resolve_member("verified-sub", SETTINGS).active is False


def test_unlinked_identity_is_not_created(stub):
    stub.add_response("get_item", {}, PARAMS)
    assert resolve_member("verified-sub", SETTINGS) is None


@pytest.mark.parametrize("item", [
    {"member_id": {"S": "verified-sub"}},
    {**ACTIVE_OFFICER, "role": {"S": "admin"}},
    {**ACTIVE_OFFICER, "active": {"S": "true"}},
    {**ACTIVE_OFFICER, "member_id": {"S": "different-member"}},
])
def test_bad_member_records_do_not_grant_access(stub, item):
    stub.add_response("get_item", {"Item": item}, PARAMS)
    with pytest.raises(APIError) as exc:
        resolve_member("verified-sub", SETTINGS)
    assert exc.value.status == 500


def test_authentication_uses_database_without_custom_resolver(stub, monkeypatch):
    monkeypatch.setattr("backend.auth.verify_access_token", lambda token, settings: {
        "sub": "verified-sub", "cognito:groups": ["Officer"],
    })
    stub.add_response("get_item", {"Item": ACTIVE_OFFICER}, PARAMS)
    app = create_app(SETTINGS)
    client = TestClient(app, raise_server_exceptions=False)
    response = client.get("/members", headers={"Authorization": "Bearer test-only"})
    assert response.status_code == 501  # Authorized; roster persistence is separate.


def test_database_failure_does_not_echo_aws_error(stub, monkeypatch):
    monkeypatch.setattr("backend.auth.verify_access_token", lambda token, settings: {
        "sub": "verified-sub", "cognito:groups": ["Officer"],
    })
    stub.add_client_error("get_item", service_error_code="AccessDeniedException",
                          service_message="private-account-data", expected_params=PARAMS)
    client = TestClient(create_app(SETTINGS), raise_server_exceptions=False)
    response = client.get("/members", headers={"Authorization": "Bearer test-only"})
    assert response.status_code == 500
    assert "private-account-data" not in response.text
