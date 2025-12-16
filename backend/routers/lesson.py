from fastapi import APIRouter, Query
from pydantic import BaseModel
from typing import List, Optional
from ..services.lesson import (
    get_all_openings, 
    search_openings, 
    get_continuations, 
    validate_move,
    generate_lesson_commentary
)

router = APIRouter(prefix="/api/lesson", tags=["lesson"])


class StartLessonRequest(BaseModel):
    opening_eco: str
    opening_name: str
    opening_moves: List[str]
    play_as: str  # "white" or "black"


class MoveRequest(BaseModel):
    moves_played: List[str]
    user_move: str
    opening_name: str
    move_number: int


@router.get("/openings")
async def list_openings(
    eco: Optional[str] = Query(None, description="Filter by ECO prefix (A, B, C, D, E)")
):
    """Get all openings for dropdown selection."""
    openings = get_all_openings()
    
    if eco:
        openings = [o for o in openings if o["eco"].startswith(eco.upper())]
    
    # Group by ECO for easier browsing
    return openings


@router.get("/openings/search")
async def search_openings_endpoint(
    q: str = Query(..., min_length=1, description="Search query")
):
    """Search openings by name or ECO code."""
    return search_openings(q)


@router.post("/start")
async def start_lesson(request: StartLessonRequest):
    """Start a new lesson. Returns the first move and commentary if Queen goes first."""
    
    # Determine if Queen moves first
    queen_plays_white = (request.play_as == "black")
    
    if queen_plays_white and len(request.opening_moves) > 0:
        # Queen plays first move (e.g., e4)
        first_move = request.opening_moves[0]
        commentary = generate_lesson_commentary(
            move=first_move,
            is_queen_move=True,
            opening_name=request.opening_name,
            move_number=1
        )
        return {
            "queen_move": first_move,
            "commentary": commentary,
            "moves_played": [first_move],
            "your_turn": True
        }
    else:
        # User plays first
        return {
            "queen_move": None,
            "commentary": f"Let's learn the {request.opening_name}. You have the first move!",
            "moves_played": [],
            "your_turn": True
        }


@router.post("/move")
async def submit_move(request: MoveRequest):
    """Submit a user move and get validation + next Queen move."""
    
    # Validate user's move
    result = validate_move(request.moves_played, request.user_move)
    
    if not result["valid"]:
        # Wrong move
        commentary = generate_lesson_commentary(
            move=request.user_move,
            is_queen_move=False,
            opening_name=request.opening_name,
            move_number=request.move_number,
            was_correct=False
        )
        return {
            "valid": False,
            "hint": result["hint"],
            "commentary": commentary,
            "continuations": result["continuations"],
            "queen_move": None
        }
    
    # Correct move!
    new_moves = request.moves_played + [request.user_move]
    
    # Generate praise for correct move
    user_commentary = generate_lesson_commentary(
        move=request.user_move,
        is_queen_move=False,
        opening_name=request.opening_name,
        move_number=request.move_number,
        was_correct=True
    )
    
    # Check if Queen has a response
    queen_continuations = get_continuations(new_moves)
    
    if queen_continuations:
        # Queen plays next move (first continuation)
        queen_move = queen_continuations[0]["move"]
        new_moves.append(queen_move)
        
        queen_commentary = generate_lesson_commentary(
            move=queen_move,
            is_queen_move=True,
            opening_name=request.opening_name,
            move_number=request.move_number + 1
        )
        
        # Check user's continuations after Queen's move
        user_continuations = get_continuations(new_moves)
        
        return {
            "valid": True,
            "user_commentary": user_commentary,
            "queen_move": queen_move,
            "queen_commentary": queen_commentary,
            "moves_played": new_moves,
            "continuations": user_continuations,
            "lesson_complete": len(user_continuations) == 0
        }
    else:
        # No more moves - lesson complete
        return {
            "valid": True,
            "user_commentary": user_commentary,
            "queen_move": None,
            "queen_commentary": "Excellent! You've completed this opening line. Well done!",
            "moves_played": new_moves,
            "continuations": [],
            "lesson_complete": True
        }


@router.get("/continuations")
async def get_continuations_endpoint(
    moves: str = Query("", description="Comma-separated moves played so far")
):
    """Get valid continuations from current position."""
    moves_list = [m.strip() for m in moves.split(",") if m.strip()]
    return get_continuations(moves_list)
