from fastapi import APIRouter, HTTPException, Depends
from config.database import get_db
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from basemodels import MemberCreate, MemberResponse
import models
from services.points import get_points
from sqlalchemy import text

router = APIRouter()

@router.post("/new_member", response_model= MemberResponse, status_code= 201)
def create_member(member: MemberCreate, db: Session = Depends(get_db)):
    new_member = models.Members(id = member.id, name = member.name, year = member.year)
    try:
        db.add(new_member)
        db.commit()
        db.refresh(new_member) 
        return {
            "id": member.id,
            "name": member.name,
            "year": member.year,
            "points": 0
        }
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail= "Member already exists")

@router.get("/member/{member_id}", response_model = MemberResponse, status_code= 200)
def get_member(member_id: str, db: Session = Depends(get_db)):
    member = db.query(models.Members).filter(models.Members.id == member_id).first()
    if member is None:
        raise HTTPException(status_code=404, detail="Member not found")
    points = get_points(db, member_id)
    return {
        "id": member_id,
        "name": member.name,
        "year": member.year,
        "points": points
    }

@router.get("/members", response_model = list[MemberResponse])
def get_members(db:Session = Depends(get_db)):
    
    join = text("""SELECT members.id, members.name, members.year, COUNT(attendances.eventid) AS points FROM members LEFT JOIN ATTENDANCES ON members.id = attendances.memberid GROUP BY members.id""")
    members = db.execute(join).mappings().all()
    return members