from fastapi import FastAPI
from .database import create_db_and_tables
from .routers import sync, games, analysis, chat, review, lesson

app = FastAPI()

app.include_router(sync.router, prefix="/api")
app.include_router(games.router, prefix="/api")
app.include_router(analysis.router, prefix="/api")
app.include_router(chat.router)
app.include_router(review.router)
app.include_router(lesson.router)

@app.on_event("startup")
def on_startup():
    create_db_and_tables()

@app.get("/")
def read_root():
    return {"message": "Chess Queen API"}
