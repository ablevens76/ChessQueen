from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List, Dict, Optional
from ..services.game_review import analyze_full_game, generate_move_commentary, generate_game_summary

router = APIRouter(prefix="/api/review", tags=["review"])


class GameReviewRequest(BaseModel):
    pgn_text: str
    white_name: str = "White"
    black_name: str = "Black"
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


class GameSummary(BaseModel):
    white_rating: int
    black_rating: int
    white_stats: Dict
    black_stats: Dict
    white_avg_cpl: float
    black_avg_cpl: float
    queen_summary: str


class GameReviewResponse(BaseModel):
    moves: List[Dict]
    summary: Dict


@router.post("/analyze-game")
async def review_game(request: GameReviewRequest) -> Dict:
    """Analyze all moves in a game and return classifications with ratings summary."""
    try:
        analysis = analyze_full_game(request.pgn_text, request.depth)
        
        # Add commentary to each move
        for move in analysis:
            move["commentary"] = generate_move_commentary(move)
        
        # Generate game summary with ratings
        summary = generate_game_summary(
            analysis, 
            white_name=request.white_name, 
            black_name=request.black_name
        )
        
        return {
            "moves": analysis,
            "summary": summary
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

