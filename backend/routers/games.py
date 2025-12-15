from fastapi import APIRouter, Depends
from sqlmodel import Session, select
from typing import List
from ..database import get_session
from ..models import Game

router = APIRouter()

@router.get("/games", response_model=List[Game])
def list_games(limit: int = 50, session: Session = Depends(get_session)):
    statement = select(Game).order_by(Game.date_played.desc()).limit(limit)
    results = session.exec(statement).all()
    return results

@router.get("/game/{game_id}", response_model=Game)
def get_game(game_id: str, session: Session = Depends(get_session)):
    game = session.get(Game, game_id)
    if not game:
        return None # Or 404
    return game
