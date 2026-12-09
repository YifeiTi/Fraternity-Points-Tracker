from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Environment only; no .env loading or AWS clients at import time."""
    model_config = SettingsConfigDict(extra="ignore")
    cors_origins: list[str] = []
    semester_timezone: str = "America/New_York"
    aws_region: str | None = None
    dynamodb_endpoint_url: str | None = None
    cognito_user_pool_id: str | None = None
    cognito_app_client_id: str | None = None
    members_table_name: str = "brotherhood-tracker-members"
    events_table_name: str = "brotherhood-tracker-events"
    attendance_table_name: str = "brotherhood-tracker-attendance"
    registrations_table_name: str = "brotherhood-tracker-registrations"
