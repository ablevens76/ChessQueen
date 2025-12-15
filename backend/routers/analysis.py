from fastapi import APIRouter, Query
from typing import List
from ..services.opening import get_opening_info
from ..services.eco_opening import get_opening_at_move, find_opening_for_moves

router = APIRouter(prefix="/analyze", tags=["analysis"])


@router.get("/opening")
async def analyze_opening(fen: str = Query(...)):
    """Check if a position is in the opening book (polyglot)."""
    return get_opening_info(fen)


@router.post("/opening/eco")
async def analyze_opening_eco(moves: List[str]):
    """
    Find opening info for a sequence of moves using ECO database.
    Expects a list of SAN moves like ["e4", "e5", "Nf3", "Nc6"]
    """
    book_end_index, eco, name = find_opening_for_moves(moves)
    return {
        "book_end_index": book_end_index,
        "eco": eco,
        "name": name,
        "total_moves_analyzed": len(moves)
    }


@router.get("/opening/eco/at-move")
async def get_opening_status_at_move(
    moves: str = Query(..., description="Comma-separated SAN moves"),
    move_index: int = Query(0, description="Current move index (0-based)")
):
    """Get opening status at a specific move index."""
    move_list = [m.strip() for m in moves.split(',') if m.strip()]
    return get_opening_at_move(move_list, move_index)
