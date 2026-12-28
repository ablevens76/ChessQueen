from __future__ import annotations

from fastapi import APIRouter, HTTPException

from ..models import GameReviewRequest, GameReviewResponse
from ..services.game_review import analyze_full_game

router = APIRouter(prefix="/api/review", tags=["review"])


@router.post("/analyze-game", response_model=GameReviewResponse)
def review_game(request: GameReviewRequest):
    """Analyze every move in a game using single-pass Win% accuracy, MultiPV gap, and caching."""
    try:
        return analyze_full_game(
            pgn_text=request.pgn_text,
            white_name=request.white_name,
            black_name=request.black_name,
            depth=request.depth,
            game_id=request.game_id,
            force=request.force,
            white_elo=request.white_elo,
            black_elo=request.black_elo,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
