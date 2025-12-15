from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from ..services.queen_chat import get_queen_service

router = APIRouter(prefix="/api/chat", tags=["chat"])

class ChatRequest(BaseModel):
    message: str
    fen: str
    pgn: str = ""
    move_number: int = 0
    total_moves: int = 0

class ChatResponse(BaseModel):
    response: str

@router.post("/queen", response_model=ChatResponse)
async def chat_with_queen(request: ChatRequest):
    """Send a message to The Queen chess coach."""
    try:
        queen = get_queen_service()
        response = queen.chat(
            message=request.message,
            fen=request.fen,
            pgn=request.pgn,
            move_number=request.move_number,
            total_moves=request.total_moves
        )
        return ChatResponse(response=response)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/analyze")
async def analyze_position(fen: str, depth: int = 15):
    """Get Stockfish analysis for a position."""
    try:
        queen = get_queen_service()
        analysis = queen.analyze_position(fen, depth)
        return analysis
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
