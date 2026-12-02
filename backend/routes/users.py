from fastapi import APIRouter, Depends, HTTPException
from config.database import get_db
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from basemodels import UserCreate, UserLogin
from pwdlib import PasswordHash
import models
from services.hashing import verify_pw

router = APIRouter()
password_hasher = PasswordHash.recommended()

@router.post("/sign-up")
def create_user(user: UserCreate, db: Session = Depends(get_db)):
    try:
        #Checks
        member = db.query(models.Members).filter_by(id = user.id).first()
        if member is None:
            raise HTTPException(status_code=404, detail="No member found with id, request a member creation in the member page.")
        password_hashed = password_hasher.hash(user.password)
        dupe_user = db.query(models.Users).filter_by(id=user.id).first()
        if dupe_user is not None:
            raise HTTPException(status_code=409, detail= "User with that id already exists")

        #new user
        new_user = models.Users(email= user.email, password = password_hashed, id = user.id, )
        db.add(new_user)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=500, detail="Something went wrong with user creation")

@router.get("/login")
def login(user:UserLogin, db: Session=Depends(get_db)):
    verify_pw(user.id, user.password, db)

        

    