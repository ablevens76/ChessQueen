from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query

from .. import config, database
from ..models import GameOut, PgnImportRequest
from ..services import ingest

router = APIRouter(prefix="/api", tags=["games"])


@router.get("/games", response_model=List[GameOut])
def list_games(
    username: Optional[str] = Query(default=None, max_length=40),
    limit: int = Query(default=50, ge=1, le=config.MAX_GAMES_LIMIT),
):
    return database.list_games(username=username, limit=limit)


@router.get("/game/{game_id}", response_model=GameOut)
def get_game(game_id: str):
    game = database.get_game(game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Game not found.")
    return game


@router.delete("/game/{game_id}")
def delete_game(game_id: str):
    deleted = database.delete_game(game_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Game not found.")
    return {"deleted": True, "id": game_id}


@router.post("/games/import-pgn", response_model=List[GameOut])
def import_pgn(payload: PgnImportRequest):
    try:
        return ingest.import_pgn_text(payload.pgn_text)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/games/seed-demo", response_model=List[GameOut])
def seed_demo():
    return ingest.seed_demo_games()


@router.post("/games/import/{username}")
def import_games_alias(
    username: str,
    background_tasks: BackgroundTasks,
    source: str = Query(default="chesscom", pattern="^(chesscom|lichess)$"),
):
    """README-documented alias for `/api/sync/{username}`."""
    try:
        clean_user = ingest.validate_username(username)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    background_tasks.add_task(ingest.ingest_games_for_player, clean_user, source)
    return {"status": f"Sync started for {clean_user}", "username": clean_user, "source": source}
