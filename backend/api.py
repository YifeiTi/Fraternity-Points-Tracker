import base64
import json
import uuid
from typing import Annotated
from fastapi import APIRouter, Depends, Query, HTTPException
from backend.auth import Principal, require_member, require_officer
from backend.settings import Settings
from backend.schemas import (
    AttendanceCreate, AttendanceHistory, AttendanceMember, AttendanceResponse, ErrorResponse,
    EventCreate, EventResponse, HealthResponse, Identifier, InactivateResponse,
    LeaderboardEntry, MemberCreate,
    MemberResponse, Page, PageQuery, PointsResponse, RegistrationResponse, LeaveResponse
)
import boto3
from boto3.dynamodb.conditions import Key, Attr
from datetime import datetime, timezone
from botocore.exceptions import ClientError

Member = Annotated[Principal, Depends(require_member)]
Officer = Annotated[Principal, Depends(require_officer)]
Pagination = Annotated[PageQuery, Query()]
router = APIRouter(responses={status: {"model": ErrorResponse} for status in (400, 401, 403, 404, 409, 429, 500, 501)})

# I am passing in the databse at the global levle when backend start up without using Depends and passing it in as an argument to each
# Should probably change in the future so tests can be mocked but im lazy
database_settings = Settings()

database_options = {
    "region_name": database_settings.aws_region,
    "endpoint_url": database_settings.dynamodb_endpoint_url,
}

dynamodb = boto3.resource("dynamodb", **database_options)
client = boto3.client("dynamodb", **database_options)
events_table = dynamodb.Table(database_settings.events_table_name)
attendance_table = dynamodb.Table(database_settings.attendance_table_name)
members_table = dynamodb.Table(database_settings.members_table_name)
registrations_table = dynamodb.Table(database_settings.registrations_table_name)

#sns stuff
sns = boto3.client("sns", region_name = database_settings.aws_region)

@router.get("/health", response_model=HealthResponse)
def health():
    return HealthResponse()


@router.get("/events", response_model=Page[EventResponse])
def list_events(principal: Member, query: Pagination):
    items = sorted(events_table.scan()["Items"], key=by_start_time)
    page, cursor = slice_page(items, query)
    return Page[EventResponse](items=[to_eventResponse(i) for i in page], next_cursor=cursor)



@router.post("/events", response_model=EventResponse, status_code=201)
def create_event(body: EventCreate, principal: Officer):
    
    event = {
        "event_id": str(uuid.uuid4()),
        "name": body.name,
        "starts_at": body.starts_at.astimezone(timezone.utc).isoformat(),
        "capacity": body.capacity,
        "registered_count": 0
    }
    events_table.put_item(Item = event)
    return to_eventResponse(event)



@router.get("/events/{event_id}", response_model=EventResponse)
def get_event(event_id: Identifier, principal: Member):
    return to_eventResponse(get_event_item(event_id))



@router.get("/events/{event_id}/attendance", response_model=Page[AttendanceResponse])
def list_attendance(event_id: Identifier, principal: Officer, query: Pagination):
    get_event_item(event_id)
    items, cursor = query_page(attendance_table, query, KeyConditionExpression=Key("event_id").eq(event_id))
    return Page[AttendanceResponse](
            items=[AttendanceResponse(member_id=i["member_id"], event_id=i["event_id"], recorded_at=i["recorded_at"]) for i in items],
            next_cursor=cursor,
    )


@router.post("/events/{event_id}/attendance", response_model=list[AttendanceResponse])
def record_attendance(event_id: Identifier, body: AttendanceCreate, principal: Officer):
    event = get_event_item(event_id)
    results = []

    for member_id in set(body.member_ids):
        member = get_member_item(member_id)  # 404 if missing
        if not member.get("active"):
            raise HTTPException(409, f"Member {member_id} is inactive")

    for member_id in set(body.member_ids):
        recorded_at = datetime.now(timezone.utc).isoformat()
        try:
            # write the attendance row and add the point together, or neither happens
            client.transact_write_items(TransactItems=[
                {"Put": {
                    "TableName": attendance_table.name,
                    "Item": {
                        "event_id": {"S": event_id},
                        "member_id": {"S": member_id},
                        "event_name": {"S": event["name"]},
                        "recorded_at": {"S": recorded_at},
                    },
                    "ConditionExpression": "attribute_not_exists(member_id)",  # only once per event
                }},
                {"Update": {
                    "TableName": members_table.name,
                    "Key": {"member_id": {"S": member_id}},
                    "UpdateExpression": "ADD total_points :one",
                    "ConditionExpression": "attribute_exists(member_id) AND #a = :true",
                    "ExpressionAttributeNames": {"#a": "active"},
                    "ExpressionAttributeValues": {":one": {"N": "1"}, ":true": {"BOOL": True}},
                }},
            ])
        except ClientError as err:
            if err.response["Error"]["Code"] != "TransactionCanceledException":
                raise
            reasons = [r["Code"] for r in err.response["CancellationReasons"]]
            if reasons[0] != "ConditionalCheckFailed":
                raise HTTPException(409, f"Member {member_id} is missing or inactive")
            # already recorded, so return the existing row without adding another point
            existing = attendance_table.get_item(Key={"event_id": event_id, "member_id": member_id})["Item"]
            recorded_at = existing["recorded_at"]

        results.append(AttendanceResponse(member_id=member_id, event_id=event_id, recorded_at=recorded_at))

    return results


@router.get("/members", response_model=Page[AttendanceMember])
def list_active_members(principal: Officer, query: Pagination):
    items = members_table.scan(FilterExpression=Attr("active").eq(True))["Items"]
    items.sort(key=by_name)
    page, cursor = slice_page(items, query)
    return Page[AttendanceMember](
        items=[AttendanceMember(member_id=i["member_id"], display_name=i["display_name"], active=True) for i in page],
        next_cursor=cursor,
    )


# Keep literal 'me' paths before parameterized member paths.
@router.get("/members/me/points", response_model=PointsResponse)
def my_points(principal: Member):
    member = get_member_item(principal.member_id)
    return PointsResponse(member_id=member["member_id"], total_points=int(member.get("total_points", 0)))


@router.get("/members/me/history", response_model=Page[AttendanceHistory])
def my_history(principal: Member, query: Pagination):
    items, cursor = query_page(
        attendance_table, query,
        IndexName="member-first",
        KeyConditionExpression=Key("member_id").eq(principal.member_id),
        ScanIndexForward=False
    )
    return Page[AttendanceHistory](
        items=[
            AttendanceHistory(member_id=i["member_id"], event_id=i["event_id"],
                              recorded_at=i["recorded_at"], event_name=i["event_name"])
            for i in items
        ],
        next_cursor=cursor,
    )


@router.get("/leaderboard", response_model=Page[LeaderboardEntry])
def leaderboard(principal: Member, query: Pagination):
    items = members_table.scan()["Items"]
    items.sort(key=by_leaderboard_rank)
    page, cursor = slice_page(items, query)
    return Page[LeaderboardEntry](
        items=[
            LeaderboardEntry(member_id=i["member_id"], display_name=i["display_name"],
                             active=i["active"], total_points=int(i.get("total_points", 0)))
            for i in page
        ],
        next_cursor=cursor,
    )


@router.post("/members", response_model=MemberResponse, status_code=201)
def add_member(body: MemberCreate, principal: Officer):
     # member_id is the Cognito sub so tokens map straight to a member row
    item = {
        "member_id": body.identity_reference,
        "identity_reference": body.identity_reference,
        "display_name": body.display_name,
        "active": True,
        "role": "member",
        "total_points": 0,
        "email": body.email,
    }
    try:
        members_table.put_item(Item=item, ConditionExpression="attribute_not_exists(member_id)")
        # Wrap the subscription in a try so member is saved at least
        try:
            subscribe_member(item["member_id"], body.email)
        except ClientError as err:
            print(f"SNS subscribe failed for {item['member_id']}: {err}")
    except ClientError as err:
        if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
            raise HTTPException(409, "Member already exists")
        raise
    return MemberResponse(member_id=item["member_id"], identity_reference=item["identity_reference"],
                          display_name=item["display_name"], active=True, email=item["email"])



@router.post("/members/{member_id}/inactivate", response_model=InactivateResponse)
def inactivate_member(member_id: Identifier, principal: Officer):
    # just set it to false
    try:
        members_table.update_item(
            Key={"member_id": member_id},
            UpdateExpression="SET #a = :false",
            ConditionExpression="attribute_exists(member_id)",
            ExpressionAttributeNames={"#a": "active"},
            ExpressionAttributeValues={":false": False},
        )
    except ClientError as err:
        if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
            raise HTTPException(404, "Member not found")
        raise
    return InactivateResponse(member_id=member_id)

#Registration Routes

#Choose what to display based on what's in the database
@router.get("/events/{event_id}/registration", response_model=RegistrationResponse)
def my_registration(event_id: Identifier, principal: Member):
    member_id = principal.member_id
    #this is just to check to make sure the event exists
    get_event_item(event_id)

    # now time to make sure the registration doesn't already exist?
    reg = registrations_table.get_item(Key={"event_id": event_id, "member_id": member_id}).get("Item")
    if reg is None:
        return RegistrationResponse(event_id=event_id, member_id=member_id)

    position = None
    if reg["status"] =="waitlist":
        position = waitlist_position(event_id, reg["waitlisted_at"])
    return RegistrationResponse(event_id=event_id, member_id=member_id, status = reg["status"], position=position)

@router.post("/events/{event_id}/leave", response_model=LeaveResponse)
def leave_event(event_id: Identifier, principal: Member):
    member_id = principal.member_id
    get_event_item(event_id)
    reg = registrations_table.get_item(Key={"event_id": event_id, "member_id": member_id}).get("Item")
    if reg is None:
        raise HTTPException(404, "You haven't joined this event")

    if reg["status"] == "waitlist":
        # waitlisted members just get removed so no seats move up
        try:
            registrations_table.delete_item(
                Key={"event_id": event_id, "member_id": member_id},
                ConditionExpression="#s = :waitlist",  # in case they got promoted a moment ago
                ExpressionAttributeNames={"#s": "status"},
                ExpressionAttributeValues={":waitlist": "waitlist"},
            )
        except ClientError as err:
            if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise HTTPException(409, "Your registration just changed, try again")
            raise
        return LeaveResponse(event_id=event_id, member_id=member_id)

    try:
        # remove the registration and free the seat in one transaction
        client.transact_write_items(TransactItems=[
            {"Delete": {
                "TableName": registrations_table.name,
                "Key": {"event_id": {"S": event_id}, "member_id": {"S": member_id}},
                "ConditionExpression": "#s = :registered",
                "ExpressionAttributeNames": {"#s": "status"},
                "ExpressionAttributeValues": {":registered": {"S": "registered"}},
            }},
            {"Update": {
                "TableName": events_table.name,
                "Key": {"event_id": {"S": event_id}},
                "UpdateExpression": "SET registered_count = registered_count - :one",
                "ExpressionAttributeValues": {":one": {"N": "1"}},
            }},
        ])
    except ClientError as err:
        if err.response["Error"]["Code"] == "TransactionCanceledException":
            raise HTTPException(409, "Your registration just changed, try again")
        raise

    promoted = promote_next(event_id)
    return LeaveResponse(event_id=event_id, member_id=member_id, promoted_member_id=promoted)

@router.post("/events/{event_id}/join", response_model=RegistrationResponse)
def join_event(event_id: Identifier, principal: Member):
    member_id = principal.member_id
    now = datetime.now(timezone.utc).isoformat()
    try:
        client.transact_write_items(TransactItems=[
            #Constrained write handles concurrency issues too :D
            {"Update": {
                "TableName": events_table.name,
                "Key": {"event_id": {"S": event_id}},
                "UpdateExpression": "SET registered_count = registered_count + :one",
                # capacity is a reserved word in dynamo so it needs the #cap placeholder
                "ConditionExpression": "attribute_exists(event_id) AND registered_count < #cap",
                "ExpressionAttributeNames": {"#cap": "capacity"},
                "ExpressionAttributeValues": {":one": {"N": "1"}},
            }},
            {"Put": {
                "TableName": registrations_table.name,
                "Item": {
                    "event_id": {"S": event_id},
                    "member_id": {"S": member_id},
                    "status": {"S": "registered"},
                    "joined_at": {"S": now},
                },
                "ConditionExpression": "attribute_not_exists(member_id)",  # one row per member per event
            }},
        ])
        return RegistrationResponse(event_id=event_id, member_id=member_id, status = "registered")
    
    except ClientError as err:
        if err.response["Error"]["Code"] != "TransactionCanceledException":
            raise
        reasons = [r["Code"] for r in err.response["CancellationReasons"]]
        if reasons[1] == "ConditionalCheckFailed":
            raise HTTPException(409, "Already registered or waitlisted")
        if "TransactionConflict" in reasons:
            raise HTTPException(409, "Someone else was joining at the same time, try again")
        #check to see if event exists, again.
        get_event_item(event_id)

    try:
        registrations_table.put_item(
            Item={
                "event_id": event_id,
                "member_id": member_id,
                "status": "waitlist",
                "waitlisted_at": now,  # cool thing is that the sparse index row only exists for items tha thave the attributes for both keys for the sparse index, so it if an entry doesn't have this, it won't exist in the secondary index at all.
            },
            ConditionExpression="attribute_not_exists(member_id)",
        )

    except ClientError as err:
        if err.response["Error"]["Code"] == "ConditionalCheckFailedException":
            raise HTTPException(409, "Already registered or waitlisted")
        raise
    return RegistrationResponse(event_id=event_id, member_id=member_id, status="waitlist",
                                position=waitlist_position(event_id, now))

#Helper methods
def get_event_item(event_id):
    item = events_table.get_item(Key={"event_id": event_id}).get("Item")
    if item is None:
        raise HTTPException(404, "Event not found")
    return item


def get_member_item(member_id):
    item = members_table.get_item(Key={"member_id": member_id}).get("Item")
    if item is None:
        raise HTTPException(404, "Member not found")
    return item


def to_eventResponse(item):
    return EventResponse(
        event_id=item["event_id"],
        name=item["name"],
        starts_at=item["starts_at"],
        #or else dynamo returns a decimal
        capacity=int(item["capacity"]), 
    )

def by_start_time(event):
    return event["starts_at"]


def by_name(member):
    return member["display_name"].lower()


def by_leaderboard_rank(member):
    # orders the members by the most points first (negative flips the order), then name, then id for ties
    return (-int(member.get("total_points", 0)), member["display_name"], member["member_id"])


#Pagination stuff honestly probably don't need tho for small project

def query_page(table, query, **kwargs):
    # cursor is just dynamo LastEvaluatedKey like last time encoded as a string
    if query.cursor:
        kwargs["ExclusiveStartKey"] = json.loads(base64.b64decode(query.cursor))
    resp = table.query(Limit=query.limit, **kwargs)
    last = resp.get("LastEvaluatedKey")
    cursor = base64.b64encode(json.dumps(last).encode()).decode() if last else None
    return resp["Items"], cursor


def slice_page(items, query):
    #For small tables we can scan everything, sort it, and then  use an offset as the cursor
    start = int(query.cursor) if query.cursor else 0
    end = start + query.limit
    return items[start:end], (str(end) if end < len(items) else None)

#Registration helpers
def promote_next(event_id):
    #Try a few times in case another request changes the waitlist at the same moment
    for attempt in range(3):
        items = registrations_table.query(
            IndexName="waitlist-index",
            KeyConditionExpression=Key("event_id").eq(event_id),
            Limit=1,  
        )["Items"]
        #if noone in sparse index return none
        if not items:
            return None
        member_id = items[0]["member_id"]

        try:
            client.transact_write_items(TransactItems=[
                {"Update": {
                    "TableName": registrations_table.name,
                    "Key": {"event_id": {"S": event_id}, "member_id": {"S": member_id}},
                    # Removing waitlisted_at takes them out of the waitlist-index
                    "UpdateExpression": "SET #s = :registered REMOVE waitlisted_at",

                    #Apparently status is a reserved word for dynamo so this part is needed oopsies.
                    "ConditionExpression": "#s = :waitlist",
                    "ExpressionAttributeNames": {"#s": "status"},
                    "ExpressionAttributeValues": {
                        #the :registered just means "registered" basically
                        ":registered": {"S": "registered"},
                        ":waitlist": {"S": "waitlist"},
                    },
                }},
                {"Update": {
                    "TableName": events_table.name,
                    "Key": {"event_id": {"S": event_id}},
                    "UpdateExpression": "SET registered_count = registered_count + :one",
                    # capacity is reserved too
                    "ConditionExpression": "registered_count < #cap",
                    "ExpressionAttributeNames": {"#cap": "capacity"},
                    "ExpressionAttributeValues": {":one": {"N": "1"}},
                }},
            ])
        except ClientError as err:
            if err.response["Error"]["Code"] != "TransactionCanceledException":
                raise
            continue  # someone else changed things

        send_promotion_email(member_id, event_id)
        return member_id
    return None

def waitlist_position(event_id, waitlisted_at):
    # position = number of people who joined the waitlist before you, plus one
    resp = registrations_table.query(
        #Name of the secondary index on registrations
        IndexName="waitlist-index",
        KeyConditionExpression=Key("event_id").eq(event_id) & Key("waitlisted_at").lt(waitlisted_at),
        Select="COUNT",
    )
    return resp["Count"] + 1

#sns helper methods, subs 1 memeber to both subscriptions
def subscribe_member(member_id, email):
    sns.subscribe(
        TopicArn=database_settings.event_updates_topic_arn,
        Protocol="email",
        Endpoint=email,
    )
    # Proomtion notification needs the filter policy because publish only accepts a topic and can't be constraintec then.
    sns.subscribe(
        TopicArn=database_settings.promotions_topic_arn,
        Protocol = "email",
        Endpoint = email,
        Attributes = {"FilterPolicy": json.dumps({"member_id": [member_id]})},
    )

#promotion email
def send_promotion_email(member_id, event_id):
    sns.publish(
        TopicArn=database_settings.promotions_topic_arn,
        Subject="You're off the waitlist! :DDDD",
        Message=f"A spot opened up and you're now registered for event {event_id}.",
        MessageAttributes={"member_id": {"DataType": "String", "StringValue": member_id}},
    )
