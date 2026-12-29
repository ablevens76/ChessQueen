from __future__ import annotations

from typing import List

import chess
from fastapi import APIRouter, HTTPException, Query

from ..models import EcoOpeningRequest, PositionAnalyzeRequest
from ..services import openings_dag, queen_chat

router = APIRouter(prefix="/api/analyze", tags=["analysis"])


@router.get("/opening")
def analyze_opening(fen: str = Query(..., min_length=1, max_length=120)):
    """Check if a position is in the Polyglot opening book."""
    try:
        return openings_dag.get_opening_dag().get_polyglot_moves(fen)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid FEN: {exc}") from exc


@router.post("/opening/eco")
def analyze_opening_eco(moves: List[str]):
    """Find deepest matching ECO opening via Zobrist position hashing (transposition-safe)."""
    return openings_dag.get_opening_dag().detect_opening(moves)


@router.post("/opening/eco-body")
def analyze_opening_eco_body(payload: EcoOpeningRequest):
    return openings_dag.get_opening_dag().detect_opening(payload.moves)


@router.get("/opening/eco/at-move")
def get_opening_status_at_move(
    moves: str = Query(..., description="Comma-separated SAN moves"),
    move_index: int = Query(0, ge=0, description="Current move index (0-based)"),
):
    move_list = [m.strip() for m in moves.split(",") if m.strip()]
    info = openings_dag.get_opening_dag().detect_opening(move_list)
    book_end = info["book_end_index"]
    in_book = move_index <= book_end if book_end >= 0 else False
    return {
        "in_book": in_book,
        "book_end_index": book_end,
        "eco": info["eco"],
        "name": info["name"],
        "current_book_move": min(move_index + 1, book_end + 1) if book_end >= 0 else 0,
    }


@router.post("/position")
def analyze_position_post(payload: PositionAnalyzeRequest):
    try:
        return queen_chat.get_queen_service().analyze_position(payload.fen, depth=payload.depth)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
