from pydantic import BaseModel, Field
from datetime import datetime

#Members
class MemberCreate(BaseModel):
    id: str = Field(min_length=2, max_length= 7)
    name: str
    year: str

class MemberResponse(BaseModel):
    id: str = Field(min_length=2, max_length= 7)
    name: str
    year: str
    points: int
    model_config = {
        "from_attributes": True
    }

#Events
class EventCreate(BaseModel):
    name: str
    date: datetime

class EventResponse(BaseModel):
    id: int
    name: str
    date: datetime
    model_config = {
        "from_attributes": True
    }

#Users
class UserCreate(BaseModel):
    email: str
    id: str
    password: str

class UserLogin(BaseModel):
    id: str
    password: str