from sqlalchemy import String, ForeignKey, Date
from sqlalchemy.orm import DeclarativeBase, mapped_column, Mapped
from datetime import date as datetype #Because i used date as column name :/

class Base(DeclarativeBase):
    pass

class Members(Base):
    __tablename__ = "members"
    id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(30))
    year: Mapped[str] = mapped_column()
    activity: Mapped[bool] = mapped_column(default=True, nullable=False)

class Events(Base):
    __tablename__ = "events"
    id: Mapped[int] = mapped_column(primary_key= True)
    name: Mapped[str] = mapped_column(String(30))
    date: Mapped[datetype] = mapped_column(Date)
    password: Mapped[str] = mapped_column(String(20), nullable=True)

class Attendances(Base):
    __tablename__ = "attendances"
    eventid: Mapped[int] = mapped_column(ForeignKey(Events.id), primary_key= True)
    memberid: Mapped[str] = mapped_column(ForeignKey(Members.id),primary_key= True)

class Users(Base):
    __tablename__="users"
    id: Mapped[str]= mapped_column(ForeignKey(Members.id), primary_key=True)
    email: Mapped[str] = mapped_column(String(60))
    password: Mapped[str] = mapped_column(String(256))
    role: Mapped[str] = mapped_column(String(10), default= "member")