# Need to add a new column to existing tables

> Base.metadaa.create_all(bind=engine)
This is creates new tabless that don't exist but doesn't update existing rows

> Alter Table events
> ADD COLUMN password VARCHAR(255)
This works but doesn't is annoying when you need to make many changes. Also doesn't work well for deploted applications
- If my fastapi code updates but the database on servers haven't it is going to error.
- If we are donig it this way, make the column nullable so even if the fastapi doesn't mandate a password input, it still allows it.

## What Alembic is Going To Do

- Keep a history of database changes in Python
 Kind of like Git but for databases


### How to install it

1. Python package so use pip to install it
2. initialize it using _alembic init alembic_
3. After initializing it creates a revision table that keeps track of database changes

### How to use it

1. Update the models with a change like a new column
2. Run _alembic revision --autogenerate -m "add event location"_
3. _alembic revision_ creates a migration file
4. _alembic history_ shows the migration history
5. _alembic upgrade_ applies the migration to postgresql
6. _alembic check_ checks to see if the models and db has deviated
7. _alembic stamp_ modifies the alembic revisions table without migrating
> This is specifically useful because I want alembic to treat my create_all() db as up to date.
8. Need to connect Base from models to alembic.ini
9. Connect to postgresql url by modifying config using set_main_option and the DB_URL
10. _alembic current_ checks what migration file the db is on.
> What is a baseline?
- A baseline is the starting schema
- I already used create_all() and that generated my table, so this creates a problem of _Alembic generating an empty baseline beacuse it sees no differences between my models and tables_

### What to do if you mess up a migration file?
> Can either modify the migration file itself or if you already applied the upgrade just do another migration.

# Authentication and actually learning JWT

## What goes in an JWT Token?
1. A Header that consists of two parts: the algorithm