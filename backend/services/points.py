from sqlalchemy.orm import Session
import models

def get_points(db: Session, member_id: str) -> int:
    attendances = db.query(models.Attendances).filter_by(memberid = member_id).count()
    return attendances