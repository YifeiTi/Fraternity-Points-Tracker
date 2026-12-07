from typing import Annotated, Generic, Literal, TypeVar
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, SecretStr, field_validator, model_validator

Identifier = Annotated[str, Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_-]+$")]
ShortText = Annotated[str, Field(min_length=1, max_length=200)]
PositiveAmount = Annotated[int, Field(strict=True, gt=0)]


class ContractModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ErrorDetail(ContractModel):
    code: str
    message: str


class ErrorResponse(ContractModel):
    error: ErrorDetail


class HealthResponse(ContractModel):
    status: Literal["ok"] = "ok"


class EventDetails(ContractModel):
    name: ShortText
    starts_at: AwareDatetime


class CodeInput(ContractModel):
    check_in_code: SecretStr = Field(min_length=4, max_length=64)

    @field_validator("check_in_code")
    @classmethod
    def valid_code(cls, value: SecretStr):
        import re
        if not re.fullmatch(r"[A-Za-z0-9_-]{4,64}", value.get_secret_value()):
            raise ValueError("Code must contain 4-64 letters, digits, underscores, or hyphens")
        return value


class EventCreate(EventDetails, CodeInput):
    pass


class EventResponse(EventDetails):
    event_id: Identifier
    attendance_count: int = Field(ge=0)
    checked_in: bool


class CheckInRequest(CodeInput):
    pass


class AttendanceResponse(ContractModel):
    member_id: Identifier
    event_id: Identifier
    recorded_at: AwareDatetime


class AwardCreate(ContractModel):
    amount: PositiveAmount
    reason: ShortText
    event_id: Identifier | None = None

    @model_validator(mode="after")
    def event_awards_are_one_point(self):
        if self.event_id is not None and self.amount != 1:
            raise ValueError("Event-linked awards must have amount 1")
        return self


class AwardResponse(AwardCreate):
    award_id: Identifier
    member_id: Identifier
    awarded_at: AwareDatetime


class MemberCreate(ContractModel):
    identity_reference: ShortText
    display_name: ShortText


class MemberResponse(MemberCreate):
    member_id: Identifier
    active: bool


class InactivateResponse(ContractModel):
    member_id: Identifier
    active: Literal[False] = False


class PointsResponse(ContractModel):
    member_id: Identifier
    total_points: int = Field(ge=0)


class LeaderboardEntry(ContractModel):
    member_id: Identifier
    display_name: ShortText
    active: bool
    total_points: int = Field(ge=0)


T = TypeVar("T")


class Page(ContractModel, Generic[T]):
    items: list[T]
    next_cursor: str | None = None


class PageQuery(ContractModel):
    limit: int = Field(default=20, ge=1, le=100)
    cursor: str | None = Field(default=None, min_length=1, max_length=2048)


class LeaderboardQuery(PageQuery):
    scope: Literal["all_time", "semester"] = "all_time"
    term: Literal["winter", "spring"] | None = None
    year: int | None = Field(default=None, ge=1900, le=9999)

    @model_validator(mode="after")
    def semester_selection(self):
        if self.scope == "semester" and (self.term is None or self.year is None):
            raise ValueError("Semester scope requires term and year")
        if self.scope == "all_time" and (self.term is not None or self.year is not None):
            raise ValueError("Term and year apply only to semester scope")
        return self
