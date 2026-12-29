from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from .. import config
from ..models import ChatRequest, ChatResponse
from ..services.queen_chat import get_queen_service

router = APIRouter(prefix="/api/chat", tags=["chat"])


@router.post("/queen", response_model=ChatResponse)
def chat_with_queen(request: ChatRequest):
    """Send a message to The Queen (offline-first tactical dossier + optional Ollama tone layer)."""
    try:
        queen = get_queen_service()
        result = queen.chat(
            message=request.message,
            fen=request.fen,
            pgn=request.pgn,
            move_number=request.move_number,
            total_moves=request.total_moves,
            history=[m.model_dump() for m in request.history],
        )
        return ChatResponse(**result)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/analyze")
def analyze_position(
    fen: str = Query(..., min_length=1, max_length=120),
    depth: int = Query(default=config.DEFAULT_DEPTH, ge=config.MIN_DEPTH, le=config.MAX_DEPTH),
):
    """Get engine evaluation and verified tactical dossier for a position."""
    try:
        return get_queen_service().analyze_position(fen, depth=depth)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
