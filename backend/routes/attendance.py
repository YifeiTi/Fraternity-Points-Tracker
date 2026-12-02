from fastapi import APIRouter, HTTPException, Depends
from config.database import get_db
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
import models

router = APIRouter()

@router.post("/attendance/{member_id}/{event_id}", status_code = 201)
def create_attendance(member_id: str, event_id: int, db:Session = Depends(get_db)):
    member = db.query(models.Members).filter_by(id = member_id).first()
    if member is None:
        raise HTTPException(status_code= 404, detail = "Member not found")
    event = db.query(models.Events).filter_by(id = event_id).first()
    if event is None:
        raise HTTPException(status_code= 404, detail= "Event not found")
    attend = models.Attendances(memberid = member_id, eventid = event_id)
    try:
        db.add(attend)
        db.commit()
        db.refresh(attend)
    except IntegrityError:
        db.rollback() 
        raise HTTPException(status_code= 409, detail= "Attendance already tracked for this member for this event")

    return {"message": "attendance tracked!"}


@router.get("/attendance/points/{member_id}")
def get_points(member_id: str, db:Session = Depends(get_db)):
    member = db.query(models.Members).filter_by(memberid = member_id).first()
    if member is None:
        raise HTTPException(status_code=404, detail= "Id invalid")
    points = db.query(models.Attendances).filter_by(memberid = member_id).count()
    return {"points": points}

