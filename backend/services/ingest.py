"""Hardened game ingestion service (Chess.com, Lichess, PGN paste, and offline Demo Pack)."""
from __future__ import annotations

import hashlib
import io
import json
import logging
import re
import threading
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import chess
import chess.pgn
import httpx

from .. import config, database
from . import demo_games, openings_dag

logger = logging.getLogger(__name__)

_USERNAME_RE = re.compile(config.USERNAME_REGEX)
_SYNC_STATUS: Dict[str, Dict[str, Any]] = {}
_SYNC_LOCK = threading.Lock()


def validate_username(username: str) -> str:
    clean = (username or "").strip()
    if not _USERNAME_RE.match(clean):
        raise ValueError(
            "Invalid username. Use 2-30 characters containing only letters, digits, '_' or '-'."
        )
    return clean


def get_sync_status(username: str) -> Dict[str, Any]:
    key = username.strip().lower()
    with _SYNC_LOCK:
        return dict(_SYNC_STATUS.get(key, {"state": "idle", "imported": 0, "error": None}))


def _set_sync_status(username: str, state: str, imported: int = 0, error: Optional[str] = None) -> None:
    key = username.strip().lower()
    with _SYNC_LOCK:
        _SYNC_STATUS[key] = {
            "state": state,
            "imported": imported,
            "error": error,
            "updated_at": database.utc_now_iso(),
        }


def _extract_opening_from_pgn(pgn_text: str) -> Dict[str, Optional[str]]:
    game = chess.pgn.read_game(io.StringIO(pgn_text))
    if not game:
        return {"eco": None, "name": None}
    board = game.board()
    sans: List[str] = []
    for move in list(game.mainline_moves())[:30]:
        sans.append(board.san(move))
        board.push(move)
    detected = openings_dag.get_opening_dag().detect_opening(sans)
    return {
        "eco": detected["eco"] or game.headers.get("ECO"),
        "name": detected["name"] or game.headers.get("Opening"),
    }


def _safe_int(value: Any) -> Optional[int]:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _parse_pgn_date(date_str: str) -> str:
    if date_str and re.match(r"^\d{4}\.\d{2}\.\d{2}$", date_str):
        return date_str.replace(".", "-") + "T12:00:00+00:00"
    return database.utc_now_iso()


def _result_pair_from_pgn(result_header: str) -> tuple:
    if result_header == "1-0":
        return "win", "resigned"
    if result_header == "0-1":
        return "resigned", "win"
    if result_header == "1/2-1/2":
        return "agreed", "agreed"
    return "?", "?"


def import_pgn_text(pgn_text: str) -> List[Dict[str, Any]]:
    """Parse one or more games from a PGN string and persist them to SQLite."""
    if not pgn_text or not pgn_text.strip():
        raise ValueError("PGN text is empty.")
    if len(pgn_text.encode("utf-8")) > config.MAX_PGN_BYTES:
        raise ValueError("PGN text exceeds maximum allowed size.")

    stream = io.StringIO(pgn_text.strip())
    imported: List[Dict[str, Any]] = []
    exporter = chess.pgn.StringExporter(headers=True, variations=False, comments=True)

    for _ in range(25):  # Bound batch import size
        game = chess.pgn.read_game(stream)
        if game is None:
            break
        moves = list(game.mainline_moves())
        if not moves:
            continue

        normalized_pgn = game.accept(exporter)
        gid = "pgn-" + hashlib.sha1(normalized_pgn.encode("utf-8")).hexdigest()[:16]
        white = game.headers.get("White", "White")
        black = game.headers.get("Black", "Black")
        w_res, b_res = _result_pair_from_pgn(game.headers.get("Result", "*"))
        opening = _extract_opening_from_pgn(normalized_pgn)

        record = {
            "id": gid,
            "source": "pgn",
            "url": game.headers.get("Site", "") if game.headers.get("Site", "").startswith("http") else "",
            "white_username": white,
            "black_username": black,
            "white_result": w_res,
            "black_result": b_res,
            "white_elo": _safe_int(game.headers.get("WhiteElo")),
            "black_elo": _safe_int(game.headers.get("BlackElo")),
            "time_control": game.headers.get("TimeControl"),
            "eco": opening["eco"],
            "opening_name": opening["name"],
            "pgn_text": normalized_pgn,
            "date_played": _parse_pgn_date(game.headers.get("Date", "")),
        }
        database.upsert_game(record)
        imported.append(database.get_game(gid) or record)

    if not imported:
        raise ValueError("No valid chess games with moves found in PGN text.")
    return imported


def seed_demo_games() -> List[Dict[str, Any]]:
    """Idempotently load curated offline demo games."""
    seeded: List[Dict[str, Any]] = []
    for g in demo_games.DEMO_GAMES:
        database.upsert_game(g)
        seeded.append(database.get_game(g["id"]) or g)
    return seeded


def _fetch_chesscom_games(username: str, max_games: int = config.MAX_SYNC_GAMES) -> int:
    headers = {"User-Agent": "ChessQueen/3.0 (https://github.com/ablevens76/ChessQueen)"}
    archives_url = f"{config.ALLOWED_CHESSCOM_ARCHIVE_PREFIX}{username}/games/archives"
    imported = 0

    with httpx.Client(timeout=15.0, headers=headers) as client:
        resp = client.get(archives_url)
        if resp.status_code == 404:
            raise ValueError(f"Chess.com user '{username}' was not found.")
        resp.raise_for_status()
        archives = resp.json().get("archives", [])

        # Fetch newest months first so sync completes quickly
        for archive_url in reversed(archives):
            if imported >= max_games:
                break
            # SSRF guard: strictly enforce Chess.com public player API host/prefix
            if not isinstance(archive_url, str) or not archive_url.startswith(config.ALLOWED_CHESSCOM_ARCHIVE_PREFIX):
                logger.warning("Rejected untrusted archive URL: %s", archive_url)
                continue

            arch_resp = client.get(archive_url)
            if arch_resp.status_code != 200:
                continue
            games_data = arch_resp.json().get("games", [])
            for g_data in reversed(games_data):
                if imported >= max_games:
                    break
                pgn_text = g_data.get("pgn")
                if not pgn_text:
                    continue
                url = g_data.get("url", "")
                tail = url.rstrip("/").split("/")[-1] if url else hashlib.sha1(pgn_text.encode("utf-8")).hexdigest()[:12]
                kind = "daily" if "/daily/" in url else "live"
                gid = f"cc-{kind}-{tail}"
                end_ts = g_data.get("end_time", 0)
                date_played = datetime.fromtimestamp(end_ts, tz=timezone.utc).isoformat() if end_ts else database.utc_now_iso()
                opening = _extract_opening_from_pgn(pgn_text)
                white_obj = g_data.get("white", {})
                black_obj = g_data.get("black", {})

                inserted = database.upsert_game(
                    {
                        "id": gid,
                        "source": "chesscom",
                        "url": url,
                        "white_username": white_obj.get("username", "?"),
                        "black_username": black_obj.get("username", "?"),
                        "white_result": white_obj.get("result", "?"),
                        "black_result": black_obj.get("result", "?"),
                        "white_elo": _safe_int(white_obj.get("rating")),
                        "black_elo": _safe_int(black_obj.get("rating")),
                        "time_control": str(g_data.get("time_control", "")),
                        "eco": opening["eco"],
                        "opening_name": opening["name"],
                        "pgn_text": pgn_text,
                        "date_played": date_played,
                    }
                )
                if inserted:
                    imported += 1

    return imported


def _fetch_lichess_games(username: str, max_games: int = 25) -> int:
    url = f"https://lichess.org/api/games/user/{username}"
    params = {"max": min(max_games, 30), "pgnInJson": "true", "clocks": "true", "opening": "true"}
    headers = {
        "Accept": "application/x-ndjson",
        "User-Agent": "ChessQueen/3.0 (https://github.com/ablevens76/ChessQueen)",
    }
    imported = 0

    with httpx.Client(timeout=20.0, headers=headers) as client:
        resp = client.get(url, params=params)
        if resp.status_code == 404:
            raise ValueError(f"Lichess user '{username}' was not found.")
        resp.raise_for_status()
        for line in resp.text.splitlines():
            if not line.strip():
                continue
            g = json.loads(line)
            pgn_text = g.get("pgn")
            if not pgn_text:
                continue
            gid = f"li-{g.get('id', hashlib.sha1(pgn_text.encode('utf-8')).hexdigest()[:12])}"
            players = g.get("players", {})
            w_p = players.get("white", {})
            b_p = players.get("black", {})
            winner = g.get("winner")
            status = g.get("status", "finished")
            if winner == "white":
                w_res, b_res = "win", status if status in ("checkmated", "resigned", "timeout") else "resigned"
            elif winner == "black":
                w_res, b_res = (status if status in ("checkmated", "resigned", "timeout") else "resigned"), "win"
            else:
                w_res, b_res = "agreed", "agreed"

            ts_ms = g.get("createdAt", 0)
            date_played = datetime.fromtimestamp(ts_ms / 1000.0, tz=timezone.utc).isoformat() if ts_ms else database.utc_now_iso()
            op = g.get("opening") or {}
            inserted = database.upsert_game(
                {
                    "id": gid,
                    "source": "lichess",
                    "url": f"https://lichess.org/{g.get('id', '')}",
                    "white_username": (w_p.get("user") or {}).get("name", "White"),
                    "black_username": (b_p.get("user") or {}).get("name", "Black"),
                    "white_result": w_res,
                    "black_result": b_res,
                    "white_elo": _safe_int(w_p.get("rating")),
                    "black_elo": _safe_int(b_p.get("rating")),
                    "time_control": f"{(g.get('clock') or {}).get('initial', 0)}+{(g.get('clock') or {}).get('increment', 0)}",
                    "eco": op.get("eco"),
                    "opening_name": op.get("name"),
                    "pgn_text": pgn_text,
                    "date_played": date_played,
                }
            )
            if inserted:
                imported += 1

    return imported


def ingest_games_for_player(username: str, source: str = "chesscom") -> int:
    clean_user = validate_username(username)
    _set_sync_status(clean_user, "running", imported=0)
    try:
        database.upsert_player(clean_user, source=source)
        if source == "lichess":
            count = _fetch_lichess_games(clean_user)
        else:
            count = _fetch_chesscom_games(clean_user)
        _set_sync_status(clean_user, "completed", imported=count)
        return count
    except Exception as exc:
        logger.warning("Sync failed for %s (%s): %s", clean_user, source, exc)
        _set_sync_status(clean_user, "error", imported=0, error=str(exc))
        return 0
