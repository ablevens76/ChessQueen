from typing import Optional, List
from sqlmodel import Field, SQLModel, Relationship
from datetime import datetime

class Player(SQLModel, table=True):
    username: str = Field(primary_key=True)
    last_synced_at: Optional[datetime] = None

class Game(SQLModel, table=True):
    id: str = Field(primary_key=True) # chess.com ID (e.g. 123456)
    url: str
    white_username: str
    black_username: str
    white_result: str
    black_result: str
    pgn_text: str
    date_played: datetime
    
    # We could add relationships here if needed later

class AnalysisCache(SQLModel, table=True):
    fen_hash: str = Field(primary_key=True)
    fen: str
    depth: int = 20
    evals: str # JSON string of evaluation
    lines: str # JSON string of lines
    created_at: datetime = Field(default_factory=datetime.utcnow)
