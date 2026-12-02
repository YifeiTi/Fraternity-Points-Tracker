from pwdlib import PasswordHash
from sqlalchemy.orm import Session
from models import Users
from fastapi import HTTPException

passwordhasher = PasswordHash.recommended()

def hash_pw(password: str)-> str:
    return passwordhasher.hash(password)

def verify_pw(login_id: str, password:str, db: Session)-> bool:
    user = db.query(Users).filter_by(id = login_id).first()
    if user is None:
        raise HTTPException(status_code= 404, detail="User ID does not exist")
    return passwordhasher.verify(password, user.password)