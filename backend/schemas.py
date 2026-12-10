from typing import Annotated, Generic, Literal, TypeVar
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

#honestly don't know why not to just make these Strings
Identifier = Annotated[str, Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_-]+$")]
ShortText = Annotated[str, Field(min_length=1, max_length=200)]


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
    capacity: int = Field(strict=True, gt=0)


class EventCreate(EventDetails):
    pass


class EventResponse(EventDetails):
    event_id: Identifier


class AttendanceCreate(ContractModel):
    member_ids: list[Identifier] = Field(min_length=1, max_length=100)


class AttendanceResponse(ContractModel):
    member_id: Identifier
    event_id: Identifier
    recorded_at: AwareDatetime


class AttendanceHistory(AttendanceResponse):
    event_name: ShortText


class MemberCreate(ContractModel):
    identity_reference: ShortText
    display_name: ShortText
    email: str


class MemberResponse(MemberCreate):
    member_id: Identifier
    active: bool


class AttendanceMember(ContractModel):
    member_id: Identifier
    display_name: ShortText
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

#Registration Responses I need to add

class RegistrationResponse(ContractModel):
    event_id: Identifier
    member_id: Identifier
    #waitlist stuff
    status: Literal["registered", "waitlist"] | None = None
    position: int | None = None

class LeaveResponse(ContractModel):
    event_id: Identifier
    member_id: Identifier
    # return who was promoted off the waitlist or else noone
    promoted_member_id: Identifier| None = None

