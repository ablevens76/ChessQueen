from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from ..models import LessonMoveRequest, StartLessonRequest
from ..services import openings_dag

router = APIRouter(prefix="/api/lesson", tags=["lesson"])


@router.get("/openings")
def list_openings(
    eco: Optional[str] = Query(None, max_length=8, description="Filter by ECO prefix (A-E)"),
    limit: int = Query(3600, ge=1, le=5000),
):
    return openings_dag.get_opening_dag().list_openings(eco_prefix=eco, limit=limit)


@router.get("/openings/search")
def search_openings(
    q: str = Query(..., min_length=1, max_length=100, description="Search query"),
    limit: int = Query(50, ge=1, le=200),
):
    return openings_dag.get_opening_dag().list_openings(query=q, limit=limit)


@router.post("/start")
def start_lesson(request: StartLessonRequest):
    return openings_dag.start_lesson(
        opening_eco=request.opening_eco,
        opening_name=request.opening_name,
        opening_moves=request.opening_moves,
        play_as=request.play_as,
    )


@router.post("/move")
def submit_move(request: LessonMoveRequest):
    try:
        return openings_dag.submit_lesson_move(
            moves_played=request.moves_played,
            user_move=request.user_move,
            opening_name=request.opening_name,
            target_moves=request.target_moves,
            hint_level=request.hint_level,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/continuations")
def get_continuations_endpoint(
    moves: str = Query("", description="Comma-separated moves played so far"),
):
    moves_list = [m.strip() for m in moves.split(",") if m.strip()]
    return openings_dag.get_opening_dag().get_continuations(moves_list)
