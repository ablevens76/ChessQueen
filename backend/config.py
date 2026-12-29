from __future__ import annotations

import os
import shutil
from pathlib import Path
from typing import List, Optional

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
BOOK_PATH = DATA_DIR / "book.bin"
TSV_FILES = ("a.tsv", "b.tsv", "c.tsv", "d.tsv", "e.tsv")

DB_PATH = os.getenv("CHESSQUEEN_DB_PATH", str(BASE_DIR / "chess_queen.db"))
OLLAMA_URL = os.getenv("CHESSQUEEN_OLLAMA_URL", "http://localhost:11434").rstrip("/")
OLLAMA_MODEL = os.getenv("CHESSQUEEN_OLLAMA_MODEL", "qwen2.5:14b")

_DEFAULT_CORS = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"
CORS_ORIGINS: List[str] = [
    origin.strip()
    for origin in os.getenv("CHESSQUEEN_CORS_ORIGINS", _DEFAULT_CORS).split(",")
    if origin.strip()
]

# Resource & security bounds
MIN_DEPTH = 1
MAX_DEPTH = 22
DEFAULT_DEPTH = 12
FALLBACK_DEPTH = 2
MAX_PGN_BYTES = 262_144
MAX_MOVES = 300
MAX_CHAT_LEN = 2_000
MAX_GAMES_LIMIT = 200
MAX_SYNC_GAMES = 40

USERNAME_REGEX = r"^[A-Za-z0-9_-]{2,30}$"
ALLOWED_CHESSCOM_ARCHIVE_PREFIX = "https://api.chess.com/pub/player/"


def detect_stockfish_path() -> Optional[str]:
    """Locate a Stockfish binary via env var, PATH, or common OS install locations."""
    env_path = os.getenv("CHESSQUEEN_STOCKFISH_PATH")
    if env_path and os.path.isfile(env_path):
        return env_path

    which_path = shutil.which("stockfish")
    if which_path:
        return which_path

    candidates = (
        "/usr/games/stockfish",
        "/usr/local/bin/stockfish",
        "/opt/homebrew/bin/stockfish",
        "/usr/bin/stockfish",
        r"C:\Program Files\Stockfish\stockfish.exe",
        r"C:\Program Files (x86)\Stockfish\stockfish.exe",
    )
    for candidate in candidates:
        if os.path.isfile(candidate):
            return candidate
    return None
