from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import config, database
from .models import HealthResponse
from .routers import analysis, chat, games, insights, lesson, review, sync
from .services import engine as engine_mod, openings_dag, queen_chat


@asynccontextmanager
async def lifespan(_app: FastAPI):
    database.init_db()
    openings_dag.get_opening_dag().ensure_loaded()
    yield
    engine_mod.close_engine_service()


app = FastAPI(
    title="ChessQueen API",
    version="3.0.0",
    description="Scientific AI chess training platform with Win% accuracy, tactical dossier, and spaced-repetition coaching.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

app.include_router(sync.router)
app.include_router(games.router)
app.include_router(analysis.router)
app.include_router(chat.router)
app.include_router(review.router)
app.include_router(lesson.router)
app.include_router(insights.router)


@app.get("/")
def read_root():
    return {"message": "ChessQueen API v3.0", "docs": "/docs"}


@app.get("/api/health", response_model=HealthResponse)
def health_check():
    eng = engine_mod.get_engine_service()
    dag = openings_dag.get_opening_dag()
    dag.ensure_loaded()
    return HealthResponse(
        status="ok",
        version="3.0.0",
        engine_name=eng.engine_name,
        stockfish_available=eng.stockfish_available,
        ollama_available=queen_chat.get_queen_service().ollama_available(),
        ollama_model=config.OLLAMA_MODEL,
        openings_loaded=len(dag.openings),
        positions_indexed=len(dag.zobrist_to_opening),
    )
