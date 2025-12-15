from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List, Dict, Optional
from ..services.game_review import analyze_full_game, generate_move_commentary

router = APIRouter(prefix="/api/review", tags=["review"])


class GameReviewRequest(BaseModel):
    pgn_text: str
    depth: int = 12


class MoveAnalysis(BaseModel):
    move_index: int
    move: str
    is_white: bool
    eval_before: int
    eval_after: int
    cp_loss: int
    classification: str
    emoji: str
    best_move: Optional[str]
    fen_after: str
    commentary: str


@router.post("/analyze-game")
async def review_game(request: GameReviewRequest) -> List[Dict]:
    """Analyze all moves in a game and return classifications."""
    try:
        analysis = analyze_full_game(request.pgn_text, request.depth)
        
        # Add commentary to each move
        for move in analysis:
            move["commentary"] = generate_move_commentary(move)
        
        return analysis
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
