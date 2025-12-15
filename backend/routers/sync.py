from fastapi import APIRouter, BackgroundTasks, HTTPException
from ..services.ingest import ingest_games_for_player

router = APIRouter()

@router.post("/sync/{username}")
async def sync_games(username: str, background_tasks: BackgroundTasks):
    # Trigger in background
    background_tasks.add_task(ingest_games_for_player, username)
    return {"status": "Sync started for user " + username}
