from fastapi import APIRouter, HTTPException, Depends
from config.database import get_db
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from basemodels import EventCreate, EventResponse
import models

router = APIRouter()

@router.post("/new_event", response_model= EventResponse, status_code= 201)
def create_event(event: EventCreate, db: Session = Depends(get_db)):
    new_event = models.Events(name = event.name, date = event.date)
    try:
        db.add(new_event)
        db.commit()
        db.refresh(new_event) 
        return new_event
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail= "event already exists")

@router.get("/event/{event_id}", response_model = EventResponse, status_code= 200)
def get_event(event_id: int, db: Session = Depends(get_db)):
    event = db.query(models.Events).filter(models.Events.id == event_id).first()
    if event is None:
        raise HTTPException(status_code=404, detail="Event not found")
    return event
