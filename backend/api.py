"""HTTP interfaces only. Implement persistence after Yifei's data model is ready."""
from typing import Annotated
from fastapi import APIRouter, Depends, Query
from backend.auth import Principal, require_member, require_officer
from backend.schemas import (
    AttendanceCreate, AttendanceResponse, AwardCreate, AwardResponse, ErrorResponse,
    EventCreate, EventResponse, HealthResponse, Identifier, InactivateResponse,
    JoinResponse, LeaderboardEntry, LeaderboardQuery, LeaveResponse, MemberCreate,
    MemberResponse, Page, PageQuery, PointsResponse,
)

Member = Annotated[Principal, Depends(require_member)]
Officer = Annotated[Principal, Depends(require_officer)]
Pagination = Annotated[PageQuery, Query()]
router = APIRouter(responses={status: {"model": ErrorResponse} for status in (400, 401, 403, 404, 409, 429, 500, 501)})


@router.get("/health", response_model=HealthResponse)
def health():
    return HealthResponse()


@router.get("/events", response_model=Page[EventResponse])
def list_events(principal: Member, query: Pagination):
    raise NotImplementedError("TODO(yifei): List events using approved DynamoDB access patterns")


@router.post("/events", response_model=EventResponse, status_code=201)
def create_event(body: EventCreate, principal: Officer):
    raise NotImplementedError("TODO(yifei): Create event with the approved DynamoDB keys")


@router.get("/events/{event_id}", response_model=EventResponse)
def get_event(event_id: Identifier, principal: Member):
    raise NotImplementedError("TODO(yifei): Load event and caller registration from DynamoDB")


@router.post("/events/{event_id}/join", response_model=JoinResponse)
def join_event(event_id: Identifier, principal: Member):
    raise NotImplementedError("TODO(yifei): Atomically enforce capacity and FIFO waitlisting")


@router.post("/events/{event_id}/leave", response_model=LeaveResponse)
def leave_event(event_id: Identifier, principal: Member):
    raise NotImplementedError("TODO(yifei): Remove signup and atomically promote the FIFO member")


@router.post("/events/{event_id}/attendance", response_model=AttendanceResponse, status_code=201)
def record_attendance(event_id: Identifier, body: AttendanceCreate, principal: Officer):
    raise NotImplementedError("TODO(yifei): Record registered member attendance without points")


# Keep literal 'me' paths before parameterized member paths.
@router.get("/members/me/points", response_model=PointsResponse)
def my_points(principal: Member):
    raise NotImplementedError("TODO(yifei): Retrieve caller point total using approved access patterns")


@router.get("/members/me/history", response_model=Page[AwardResponse])
def my_history(principal: Member, query: Pagination):
    raise NotImplementedError("TODO(yifei): Retrieve caller award history with opaque pagination")


@router.get("/members/{member_id}/points", response_model=PointsResponse)
def member_points(member_id: Identifier, principal: Officer):
    raise NotImplementedError("TODO(yifei): Retrieve requested member total from DynamoDB")


@router.get("/members/{member_id}/history", response_model=Page[AwardResponse])
def member_history(member_id: Identifier, principal: Officer, query: Pagination):
    raise NotImplementedError("TODO(yifei): Retrieve requested member award history from DynamoDB")


@router.post("/members/{member_id}/points", response_model=AwardResponse, status_code=201)
def award_points(member_id: Identifier, body: AwardCreate, principal: Officer):
    raise NotImplementedError("TODO(yifei): Persist award; atomically enforce one point per member/event")


@router.get("/leaderboard", response_model=Page[LeaderboardEntry])
def leaderboard(principal: Member, query: Annotated[LeaderboardQuery, Query()]):
    raise NotImplementedError("TODO(yifei): Query totals by award date; sort points then name then ID")


@router.post("/members", response_model=MemberResponse, status_code=201)
def add_member(body: MemberCreate, principal: Officer):
    raise NotImplementedError("TODO(yifei): Link existing Cognito identity and persist chapter record")


@router.post("/members/{member_id}/inactivate", response_model=InactivateResponse)
def inactivate_member(member_id: Identifier, principal: Officer):
    raise NotImplementedError("TODO(yifei): Inactivate, remove signups, promote FIFO, preserve history")
