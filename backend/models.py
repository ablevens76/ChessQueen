from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

from . import config


class HealthResponse(BaseModel):
    status: str = "ok"
    version: str = "3.0.0"
    engine_name: str
    stockfish_available: bool
    ollama_available: bool
    ollama_model: str
    openings_loaded: int
    positions_indexed: int


class GameOut(BaseModel):
    id: str
    source: str = "pgn"
    url: str = ""
    white_username: str
    black_username: str
    white_result: str
    black_result: str
    white_elo: Optional[int] = None
    black_elo: Optional[int] = None
    time_control: Optional[str] = None
    eco: Optional[str] = None
    opening_name: Optional[str] = None
    pgn_text: str
    date_played: str
    has_review: bool = False


class PgnImportRequest(BaseModel):
    pgn_text: str = Field(..., min_length=1, max_length=config.MAX_PGN_BYTES)


class GameReviewRequest(BaseModel):
    pgn_text: str = Field(..., min_length=1, max_length=config.MAX_PGN_BYTES)
    white_name: str = Field(default="White", max_length=80)
    black_name: str = Field(default="Black", max_length=80)
    depth: int = Field(default=config.DEFAULT_DEPTH, ge=config.MIN_DEPTH, le=config.MAX_DEPTH)
    game_id: Optional[str] = Field(default=None, max_length=128)
    force: bool = False
    white_elo: Optional[int] = Field(default=None, ge=100, le=3500)
    black_elo: Optional[int] = Field(default=None, ge=100, le=3500)


class RatingEstimateOut(BaseModel):
    rating: int
    ci: int
    sample_moves: int
    reliable: bool


class MoveAnalysisOut(BaseModel):
    move_index: int
    move: str
    move_uci: str
    is_white: bool
    phase: str
    eval_before: Optional[int] = None
    eval_after: Optional[int] = None
    mate_before: Optional[int] = None
    mate_after: Optional[int] = None
    win_before: float
    win_after: float
    win_loss: float
    cp_loss: int
    accuracy: float
    classification: str
    emoji: str
    best_move: Optional[str] = None
    best_move_uci: Optional[str] = None
    multipv_gap: float = 0.0
    pv_san: List[str] = Field(default_factory=list)
    motifs: List[str] = Field(default_factory=list)
    clock_seconds: Optional[float] = None
    is_book: bool = False
    fen_before: str
    fen_after: str
    commentary: str


class GameSummaryOut(BaseModel):
    white_rating: int
    black_rating: int
    white_rating_detail: RatingEstimateOut
    black_rating_detail: RatingEstimateOut
    white_accuracy: float
    black_accuracy: float
    white_stats: Dict[str, int]
    black_stats: Dict[str, int]
    white_avg_cpl: float
    black_avg_cpl: float
    eco: Optional[str] = None
    opening_name: Optional[str] = None
    book_end_index: int = -1
    phase_accuracy: Dict[str, Dict[str, Optional[float]]]
    turning_point_index: Optional[int] = None
    engine_name: str
    puzzles_created: int = 0
    queen_summary: str


class GameReviewResponse(BaseModel):
    moves: List[MoveAnalysisOut]
    summary: GameSummaryOut
    cached: bool = False


class ChatMessage(BaseModel):
    role: Literal["user", "assistant", "queen"]
    text: str = Field(..., max_length=config.MAX_CHAT_LEN)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=config.MAX_CHAT_LEN)
    fen: str = Field(..., min_length=1, max_length=120)
    pgn: str = Field(default="", max_length=config.MAX_PGN_BYTES)
    move_number: int = Field(default=0, ge=0, le=config.MAX_MOVES * 2)
    total_moves: int = Field(default=0, ge=0, le=config.MAX_MOVES * 2)
    history: List[ChatMessage] = Field(default_factory=list)


class ChatResponse(BaseModel):
    response: str
    source: str = "dossier"
    engine_name: str = ""
    dossier: Optional[Dict[str, Any]] = None


class StartLessonRequest(BaseModel):
    opening_eco: str = Field(default="", max_length=16)
    opening_name: str = Field(..., min_length=1, max_length=200)
    opening_moves: List[str] = Field(..., min_length=1, max_length=60)
    play_as: Literal["white", "black"] = "white"


class LessonMoveRequest(BaseModel):
    moves_played: List[str] = Field(default_factory=list, max_length=60)
    user_move: str = Field(..., min_length=1, max_length=16)
    opening_name: str = Field(..., min_length=1, max_length=200)
    target_moves: List[str] = Field(default_factory=list, max_length=60)
    play_as: Literal["white", "black"] = "white"
    move_number: int = Field(default=1, ge=1, le=60)
    hint_level: int = Field(default=1, ge=1, le=3)


class PositionAnalyzeRequest(BaseModel):
    fen: str = Field(..., min_length=1, max_length=120)
    depth: int = Field(default=config.DEFAULT_DEPTH, ge=config.MIN_DEPTH, le=config.MAX_DEPTH)


class EcoOpeningRequest(BaseModel):
    moves: List[str] = Field(default_factory=list, max_length=config.MAX_MOVES * 2)


class PuzzleAttemptRequest(BaseModel):
    move_uci: str = Field(..., min_length=4, max_length=6)
    used_hint: bool = False
