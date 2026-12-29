from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Generator, List, Optional

from . import config


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _resolve_db_path(db_path: Optional[str] = None) -> str:
    return db_path or config.DB_PATH


def get_connection(db_path: Optional[str] = None) -> sqlite3.Connection:
    conn = sqlite3.connect(_resolve_db_path(db_path), timeout=10.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA busy_timeout=5000;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


@contextmanager
def db_session(db_path: Optional[str] = None) -> Generator[sqlite3.Connection, None, None]:
    conn = get_connection(db_path)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: Optional[str] = None) -> None:
    with db_session(db_path) as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS players (
                username TEXT PRIMARY KEY,
                source TEXT NOT NULL DEFAULT 'chesscom',
                last_synced_at TEXT
            );

            CREATE TABLE IF NOT EXISTS games (
                id TEXT PRIMARY KEY,
                source TEXT NOT NULL DEFAULT 'pgn',
                url TEXT NOT NULL DEFAULT '',
                white_username TEXT NOT NULL,
                black_username TEXT NOT NULL,
                white_result TEXT NOT NULL DEFAULT '?',
                black_result TEXT NOT NULL DEFAULT '?',
                white_elo INTEGER,
                black_elo INTEGER,
                time_control TEXT,
                eco TEXT,
                opening_name TEXT,
                pgn_text TEXT NOT NULL,
                date_played TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_games_date ON games(date_played DESC);
            CREATE INDEX IF NOT EXISTS idx_games_white ON games(LOWER(white_username));
            CREATE INDEX IF NOT EXISTS idx_games_black ON games(LOWER(black_username));

            CREATE TABLE IF NOT EXISTS analysis_cache (
                cache_key TEXT PRIMARY KEY,
                fen TEXT NOT NULL,
                depth INTEGER NOT NULL,
                engine_name TEXT NOT NULL,
                eval_cp INTEGER,
                mate_in INTEGER,
                pv_json TEXT NOT NULL,
                multipv_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS game_reviews (
                game_id TEXT PRIMARY KEY,
                depth INTEGER NOT NULL,
                engine_name TEXT NOT NULL,
                review_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS personal_puzzles (
                id TEXT PRIMARY KEY,
                game_id TEXT,
                fen TEXT NOT NULL,
                best_move_uci TEXT NOT NULL,
                best_move_san TEXT NOT NULL,
                played_move_san TEXT NOT NULL,
                motif TEXT NOT NULL,
                win_loss REAL NOT NULL,
                side TEXT NOT NULL,
                ease_factor REAL NOT NULL DEFAULT 2.5,
                interval_days INTEGER NOT NULL DEFAULT 1,
                repetitions INTEGER NOT NULL DEFAULT 0,
                next_review_at TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_puzzles_next_review ON personal_puzzles(next_review_at);
            """
        )


def upsert_player(username: str, source: str = "chesscom", db_path: Optional[str] = None) -> None:
    with db_session(db_path) as conn:
        conn.execute(
            """
            INSERT INTO players (username, source, last_synced_at)
            VALUES (?, ?, ?)
            ON CONFLICT(username) DO UPDATE SET
                source = excluded.source,
                last_synced_at = excluded.last_synced_at
            """,
            (username, source, utc_now_iso()),
        )


def upsert_game(game: Dict[str, Any], db_path: Optional[str] = None) -> bool:
    """Insert game if missing; returns True if newly inserted."""
    with db_session(db_path) as conn:
        cursor = conn.execute(
            """
            INSERT OR IGNORE INTO games (
                id, source, url, white_username, black_username,
                white_result, black_result, white_elo, black_elo,
                time_control, eco, opening_name, pgn_text, date_played, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                game["id"],
                game.get("source", "pgn"),
                game.get("url", ""),
                game["white_username"],
                game["black_username"],
                game.get("white_result", "?"),
                game.get("black_result", "?"),
                game.get("white_elo"),
                game.get("black_elo"),
                game.get("time_control"),
                game.get("eco"),
                game.get("opening_name"),
                game["pgn_text"],
                game["date_played"],
                game.get("created_at") or utc_now_iso(),
            ),
        )
        return cursor.rowcount > 0


def list_games(
    username: Optional[str] = None,
    limit: int = 50,
    db_path: Optional[str] = None,
) -> List[Dict[str, Any]]:
    bounded_limit = max(1, min(config.MAX_GAMES_LIMIT, limit))
    with db_session(db_path) as conn:
        if username:
            uname = username.strip().lower()
            rows = conn.execute(
                """
                SELECT g.*,
                       EXISTS(SELECT 1 FROM game_reviews r WHERE r.game_id = g.id) AS has_review
                FROM games g
                WHERE LOWER(g.white_username) = ? OR LOWER(g.black_username) = ?
                ORDER BY g.date_played DESC, g.created_at DESC
                LIMIT ?
                """,
                (uname, uname, bounded_limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT g.*,
                       EXISTS(SELECT 1 FROM game_reviews r WHERE r.game_id = g.id) AS has_review
                FROM games g
                ORDER BY g.date_played DESC, g.created_at DESC
                LIMIT ?
                """,
                (bounded_limit,),
            ).fetchall()
    result = []
    for row in rows:
        item = dict(row)
        item["has_review"] = bool(item.get("has_review", 0))
        result.append(item)
    return result


def get_game(game_id: str, db_path: Optional[str] = None) -> Optional[Dict[str, Any]]:
    with db_session(db_path) as conn:
        row = conn.execute(
            """
            SELECT g.*,
                   EXISTS(SELECT 1 FROM game_reviews r WHERE r.game_id = g.id) AS has_review
            FROM games g
            WHERE g.id = ?
            """,
            (game_id,),
        ).fetchone()
    if not row:
        return None
    item = dict(row)
    item["has_review"] = bool(item.get("has_review", 0))
    return item


def delete_game(game_id: str, db_path: Optional[str] = None) -> bool:
    with db_session(db_path) as conn:
        cursor = conn.execute("DELETE FROM games WHERE id = ?", (game_id,))
        return cursor.rowcount > 0


def get_cached_analysis(cache_key: str, db_path: Optional[str] = None) -> Optional[Dict[str, Any]]:
    with db_session(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM analysis_cache WHERE cache_key = ?",
            (cache_key,),
        ).fetchone()
    if not row:
        return None
    return {
        "cache_key": row["cache_key"],
        "fen": row["fen"],
        "depth": row["depth"],
        "engine_name": row["engine_name"],
        "eval_cp": row["eval_cp"],
        "mate_in": row["mate_in"],
        "pv_uci": json.loads(row["pv_json"]),
        "multipv": json.loads(row["multipv_json"]),
    }


def put_cached_analysis(
    cache_key: str,
    fen: str,
    depth: int,
    engine_name: str,
    eval_cp: Optional[int],
    mate_in: Optional[int],
    pv_uci: List[str],
    multipv: List[Dict[str, Any]],
    db_path: Optional[str] = None,
) -> None:
    with db_session(db_path) as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO analysis_cache (
                cache_key, fen, depth, engine_name, eval_cp, mate_in,
                pv_json, multipv_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                cache_key,
                fen,
                depth,
                engine_name,
                eval_cp,
                mate_in,
                json.dumps(pv_uci),
                json.dumps(multipv),
                utc_now_iso(),
            ),
        )


def get_cached_game_review(
    game_id: str,
    min_depth: int = 1,
    db_path: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    with db_session(db_path) as conn:
        row = conn.execute(
            "SELECT depth, engine_name, review_json, created_at FROM game_reviews WHERE game_id = ?",
            (game_id,),
        ).fetchone()
    if not row:
        return None
    if row["depth"] < min_depth:
        return None
    data = json.loads(row["review_json"])
    data["cached"] = True
    return data


def save_game_review(
    game_id: str,
    depth: int,
    engine_name: str,
    review: Dict[str, Any],
    db_path: Optional[str] = None,
) -> None:
    with db_session(db_path) as conn:
        exists = conn.execute("SELECT 1 FROM games WHERE id = ?", (game_id,)).fetchone()
        if not exists:
            return
        conn.execute(
            """
            INSERT OR REPLACE INTO game_reviews (game_id, depth, engine_name, review_json, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (game_id, depth, engine_name, json.dumps(review), utc_now_iso()),
        )


def list_all_game_reviews(username: Optional[str] = None, db_path: Optional[str] = None) -> List[Dict[str, Any]]:
    with db_session(db_path) as conn:
        if username:
            uname = username.strip().lower()
            rows = conn.execute(
                """
                SELECT g.id, g.white_username, g.black_username, g.white_result, g.black_result,
                       g.white_elo, g.black_elo, g.eco, g.opening_name, g.date_played,
                       r.review_json
                FROM game_reviews r
                JOIN games g ON g.id = r.game_id
                WHERE LOWER(g.white_username) = ? OR LOWER(g.black_username) = ?
                ORDER BY g.date_played DESC
                """,
                (uname, uname),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT g.id, g.white_username, g.black_username, g.white_result, g.black_result,
                       g.white_elo, g.black_elo, g.eco, g.opening_name, g.date_played,
                       r.review_json
                FROM game_reviews r
                JOIN games g ON g.id = r.game_id
                ORDER BY g.date_played DESC
                """
            ).fetchall()
    out = []
    for row in rows:
        item = dict(row)
        item["review"] = json.loads(item.pop("review_json"))
        out.append(item)
    return out


def upsert_puzzle(puzzle: Dict[str, Any], db_path: Optional[str] = None) -> bool:
    with db_session(db_path) as conn:
        cursor = conn.execute(
            """
            INSERT OR IGNORE INTO personal_puzzles (
                id, game_id, fen, best_move_uci, best_move_san,
                played_move_san, motif, win_loss, side,
                ease_factor, interval_days, repetitions, next_review_at, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                puzzle["id"],
                puzzle.get("game_id"),
                puzzle["fen"],
                puzzle["best_move_uci"],
                puzzle["best_move_san"],
                puzzle["played_move_san"],
                puzzle["motif"],
                float(puzzle["win_loss"]),
                puzzle["side"],
                2.5,
                1,
                0,
                utc_now_iso(),
                utc_now_iso(),
            ),
        )
        return cursor.rowcount > 0


def list_puzzles(due_only: bool = False, limit: int = 50, db_path: Optional[str] = None) -> List[Dict[str, Any]]:
    bounded_limit = max(1, min(200, limit))
    with db_session(db_path) as conn:
        if due_only:
            rows = conn.execute(
                """
                SELECT * FROM personal_puzzles
                WHERE next_review_at <= ?
                ORDER BY next_review_at ASC, win_loss DESC
                LIMIT ?
                """,
                (utc_now_iso(), bounded_limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT * FROM personal_puzzles
                ORDER BY next_review_at ASC, win_loss DESC
                LIMIT ?
                """,
                (bounded_limit,),
            ).fetchall()
    return [dict(r) for r in rows]


def update_puzzle_sm2(puzzle_id: str, quality: int, db_path: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """Update SM-2 scheduling state (quality: 0..5). Returns updated puzzle or None."""
    q = max(0, min(5, int(quality)))
    with db_session(db_path) as conn:
        row = conn.execute("SELECT * FROM personal_puzzles WHERE id = ?", (puzzle_id,)).fetchone()
        if not row:
            return None

        ef = float(row["ease_factor"])
        reps = int(row["repetitions"])
        interval = int(row["interval_days"])

        if q < 3:
            reps = 0
            interval = 1
        else:
            if reps == 0:
                interval = 1
            elif reps == 1:
                interval = 6
            else:
                interval = max(1, round(interval * ef))
            reps += 1

        ef = ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
        ef = max(1.3, round(ef, 3))
        next_review = (datetime.now(timezone.utc) + timedelta(days=interval)).isoformat()

        conn.execute(
            """
            UPDATE personal_puzzles
            SET ease_factor = ?, interval_days = ?, repetitions = ?, next_review_at = ?
            WHERE id = ?
            """,
            (ef, interval, reps, next_review, puzzle_id),
        )
        updated = conn.execute("SELECT * FROM personal_puzzles WHERE id = ?", (puzzle_id,)).fetchone()
    return dict(updated) if updated else None
