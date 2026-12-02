from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from routes import members, events, attendance, users
from config.database import engine
import models


app = FastAPI()
app.include_router(members.router)
app.include_router(events.router)
app.include_router(attendance.router)
app.include_router(users.router)


app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],  # React's default port
    allow_credentials=True,
    allow_methods=["*"],  # Allow all HTTP methods
    allow_headers=["*"],  # Allow all headers
)

@app.get("/")
def home():
    return{"message": "hello world"}

@app.get("/health")
async def health():
    return {"status": "ok"}

