from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from .. import database
from ..models import PuzzleAttemptRequest
from ..services import insights

router = APIRouter(prefix="/api", tags=["insights"])


@router.get("/insights")
def get_insights(username: Optional[str] = Query(default=None, max_length=40)):
    """Cross-game Weakness Genome, Tilt Cascade, Time-Trouble & Opening Repertoire analytics."""
    return insights.compute_insights(username=username)


@router.get("/puzzles")
def get_puzzles(
    due_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=200),
):
    return database.list_puzzles(due_only=due_only, limit=limit)


@router.post("/puzzles/{puzzle_id}/attempt")
def submit_puzzle_attempt(puzzle_id: str, payload: PuzzleAttemptRequest):
    puzzles = {p["id"]: p for p in database.list_puzzles(due_only=False, limit=200)}
    puzzle = puzzles.get(puzzle_id)
    if not puzzle:
        raise HTTPException(status_code=404, detail="Puzzle not found.")

    correct = payload.move_uci.strip().lower() == puzzle["best_move_uci"].strip().lower()
    if correct and not payload.used_hint:
        quality = 5
    elif correct:
        quality = 3
    else:
        quality = 1

    updated = database.update_puzzle_sm2(puzzle_id, quality=quality)
    return {
        "correct": correct,
        "expected_move_uci": puzzle["best_move_uci"],
        "expected_move_san": puzzle["best_move_san"],
        "quality": quality,
        "puzzle": updated,
    }
