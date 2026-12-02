# Backend

## Pydantic

-   model_config = {
        "from_attributes": True
    }
    > makes it so that pydantic takes in a list of items and matches it to the original schema

## SQL Alchemy

- refresh(object)
> updates the python value with information that may have been generated from the database

- If an object exists already
> It will raise an integrity error

- db.rollback()
> if an error arises during a transaction, a rollback is necessary because the sqlalchemy orm will be in a failed state

- An idea to understand is that sqlalchemy models are nothing but python representations of the Postgresql tables. It's just a tool for communication. Changing the python models do not automatically modify the tables in postgresql.
## Status Codes

|Code|Use Case|
|----|----|
|201|Success Creating an object|
|404|Object not found|
|409|Conflict has been detected|

## FastAPI
- The varaible in the header will match the value in the function input
> ie. /{member_id} will match the member_id: str and matches type for you :DD

## postgresQL
> How to use
1. Start the PostgreSQL Server using SQL Shell
2. Make a database if haven't
> CREATE DATABASE db_name; 
3. Connect to said database 
> \c db_name
3. At this point you're in the database but without anytables, can check with \dt
4. Need a line in main.py to make the tables
> models.Base.metadata.createall(bind=engine)

## Raw SQL
- """SELECT *, COUNT(attendances.eventid) FROM members LEFT JOIN ATTENDANCES ON members.id = attendances.memberid GROUP BY members.id"""
> Notes: Don't use * to select cause that is going to select all fields from both tables
> since i am using an aggregate, i need groupby a field
> in my response model, it expects points field so need to rename Count AS points
> Then you could use .mappings() to turn all of the row objects into the dictionary