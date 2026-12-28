from __future__ import annotations

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query

from ..services import ingest

router = APIRouter(prefix="/api", tags=["sync"])


@router.post("/sync/{username}")
def sync_games(
    username: str,
    background_tasks: BackgroundTasks,
    source: str = Query(default="chesscom", pattern="^(chesscom|lichess)$"),
):
    try:
        clean_user = ingest.validate_username(username)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    background_tasks.add_task(ingest.ingest_games_for_player, clean_user, source)
    return {
        "status": f"Sync started for {clean_user}",
        "username": clean_user,
        "source": source,
    }


@router.get("/sync/status/{username}")
def sync_status(username: str):
    try:
        clean_user = ingest.validate_username(username)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return ingest.get_sync_status(clean_user)
