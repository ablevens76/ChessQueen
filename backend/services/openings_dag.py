"""Zobrist transposition-proof Opening DAG, Polyglot book reader, and target-scoped Lesson Mode.

Replaces duplicate SAN-string caches (`eco_opening.py` and `lesson.py`) with a single
chess-board-verified Zobrist index loaded once at startup.
"""
from __future__ import annotations

import logging
import re
import threading
from typing import Any, Dict, List, Optional, Set, Tuple

import chess
import chess.polyglot

from .. import config

logger = logging.getLogger(__name__)

_PIECE_FULL_NAMES = {
    "N": "knight",
    "B": "bishop",
    "R": "rook",
    "Q": "queen",
    "K": "king",
}


def normalize_san_tokens(pgn_moves: str) -> List[str]:
    cleaned = re.sub(r"\{[^}]*\}", " ", pgn_moves)
    cleaned = re.sub(r"\d+\.+\s*", " ", cleaned)
    cleaned = re.sub(r"[!?]+", "", cleaned)
    tokens: List[str] = []
    for tok in cleaned.split():
        if tok in ("1-0", "0-1", "1/2-1/2", "*"):
            continue
        tok = tok.replace("0-0-0", "O-O-O").replace("0-0", "O-O")
        tokens.append(tok)
    return tokens


class OpeningDAG:
    """Thread-safe Zobrist-hashed opening database built from Lichess ECO TSVs."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._loaded = False
        self.openings: List[Dict[str, Any]] = []
        # zobrist_hash -> (eco, name, depth_plies)
        self.zobrist_to_opening: Dict[int, Tuple[str, str, int]] = {}
        # zobrist_hash -> set of SAN moves continuing to at least one ECO line
        self.zobrist_edges: Dict[int, Dict[str, str]] = {}

    def ensure_loaded(self) -> None:
        if self._loaded:
            return
        with self._lock:
            if self._loaded:
                return
            self._load()
            self._loaded = True

    def _load(self) -> None:
        openings: List[Dict[str, Any]] = []
        zmap: Dict[int, Tuple[str, str, int]] = {}
        edges: Dict[int, Dict[str, str]] = {}

        for tsv_name in config.TSV_FILES:
            path = config.DATA_DIR / tsv_name
            if not path.is_file():
                continue
            with path.open("r", encoding="utf-8") as fh:
                for line in fh:
                    line = line.strip()
                    if not line or line.startswith("eco"):
                        continue
                    parts = line.split("\t")
                    if len(parts) < 3:
                        continue
                    eco, name, pgn = parts[0].strip(), parts[1].strip(), parts[2].strip()
                    tokens = normalize_san_tokens(pgn)
                    if not tokens:
                        continue

                    board = chess.Board()
                    valid_moves: List[str] = []
                    hashes: List[int] = [chess.polyglot.zobrist_hash(board)]
                    ok = True
                    for san in tokens:
                        try:
                            move = board.parse_san(san)
                        except ValueError:
                            ok = False
                            break
                        canonical_san = board.san(move)
                        cur_hash = hashes[-1]
                        board.push(move)
                        nxt_hash = chess.polyglot.zobrist_hash(board)
                        edges.setdefault(cur_hash, {})[canonical_san] = name
                        valid_moves.append(canonical_san)
                        hashes.append(nxt_hash)

                    if not ok or not valid_moves:
                        continue

                    end_hash = hashes[-1]
                    depth = len(valid_moves)
                    existing = zmap.get(end_hash)
                    if existing is None or depth >= existing[2]:
                        zmap[end_hash] = (eco, name, depth)

                    openings.append(
                        {
                            "eco": eco,
                            "name": name,
                            "moves": valid_moves,
                            "pgn": pgn,
                            "end_hash": f"{end_hash:016x}",
                        }
                    )

        self.openings = openings
        self.zobrist_to_opening = zmap
        self.zobrist_edges = edges
        logger.info("Loaded %d openings across %d Zobrist positions.", len(openings), len(zmap))

    def detect_opening(self, moves_san: List[str]) -> Dict[str, Any]:
        """Detect deepest matching opening using Zobrist position hashing (transposition-safe)."""
        self.ensure_loaded()
        board = chess.Board()
        book_end_index = -1
        best_eco: Optional[str] = None
        best_name: Optional[str] = None

        for idx, san in enumerate(moves_san):
            try:
                move = board.parse_san(san)
            except ValueError:
                break
            board.push(move)
            zhash = chess.polyglot.zobrist_hash(board)
            match = self.zobrist_to_opening.get(zhash)
            if match is not None:
                book_end_index = idx
                best_eco, best_name, _ = match

        return {
            "book_end_index": book_end_index,
            "in_book_plies": book_end_index + 1 if book_end_index >= 0 else 0,
            "eco": best_eco,
            "name": best_name,
            "total_moves_analyzed": len(moves_san),
        }

    def get_polyglot_moves(self, fen: str) -> Dict[str, Any]:
        """Safely look up Polyglot book moves for a FEN."""
        board = chess.Board(fen)  # Caller handles ValueError -> HTTP 400
        if not config.BOOK_PATH.is_file():
            return {"is_book": False, "opening_name": None, "moves": []}

        try:
            with chess.polyglot.open_reader(str(config.BOOK_PATH)) as reader:
                entries = list(reader.find_all(board))
        except Exception as exc:
            logger.warning("Polyglot book read error: %s", exc)
            return {"is_book": False, "opening_name": None, "moves": []}

        moves: List[Dict[str, Any]] = []
        for entry in entries:
            if entry.move in board.legal_moves:
                moves.append(
                    {
                        "move": entry.move.uci(),
                        "san": board.san(entry.move),
                        "weight": entry.weight,
                        "learn": entry.learn,
                    }
                )
        zhash = chess.polyglot.zobrist_hash(board)
        eco_match = self.zobrist_to_opening.get(zhash)
        return {
            "is_book": len(moves) > 0,
            "eco": eco_match[0] if eco_match else None,
            "opening_name": eco_match[1] if eco_match else None,
            "moves": moves,
        }

    def list_openings(
        self,
        eco_prefix: Optional[str] = None,
        query: Optional[str] = None,
        limit: int = 3600,
    ) -> List[Dict[str, Any]]:
        self.ensure_loaded()
        out = self.openings
        if eco_prefix:
            pref = eco_prefix.strip().upper()
            out = [o for o in out if o["eco"].upper().startswith(pref)]
        if query:
            q = query.strip().lower()
            out = [o for o in out if q in o["name"].lower() or q in o["eco"].lower()]
        return [
            {"eco": o["eco"], "name": o["name"], "moves": o["moves"], "pgn": o["pgn"]}
            for o in out[: max(1, limit)]
        ]

    def get_continuations(self, moves_played: List[str]) -> List[Dict[str, str]]:
        self.ensure_loaded()
        board = chess.Board()
        for san in moves_played:
            try:
                move = board.parse_san(san)
            except ValueError:
                return []
            board.push(move)
        zhash = chess.polyglot.zobrist_hash(board)
        edge_map = self.zobrist_edges.get(zhash, {})
        return [{"move": san, "opening_name": name} for san, name in edge_map.items()]


def _socratic_hint(target_san: str, hint_level: int) -> str:
    """3-Tier Socratic Hint Ladder with proper castling handling."""
    clean = target_san.replace("+", "").replace("#", "")
    if clean in ("O-O", "0-0"):
        if hint_level == 1:
            return "Think about getting your king out of the center and connecting your rooks."
        if hint_level == 2:
            return "It's time to castle kingside to tuck your king into safety!"
        return f"Play **{target_san}** (kingside castling)."
    if clean in ("O-O-O", "0-0-0"):
        if hint_level == 1:
            return "Your king wants safety and your rook wants an open center file."
        if hint_level == 2:
            return "It's time to castle queenside!"
        return f"Play **{target_san}** (queenside castling)."

    dest = clean[-2:] if len(clean) >= 2 and clean[-2].isalpha() and clean[-1].isdigit() else clean
    if clean[0] in _PIECE_FULL_NAMES:
        piece_name = _PIECE_FULL_NAMES[clean[0]]
        if hint_level == 1:
            return "Look to activate a piece with tempo toward the center or key diagonal."
        if hint_level == 2:
            return f"Your **{piece_name}** wants to move here."
        return f"The target move is **{target_san}** (moving the {piece_name} to {dest})."

    # Pawn move
    if hint_level == 1:
        return "Stake a claim in the center or challenge your opponent's pawn structure."
    if hint_level == 2:
        return "A **pawn** move is the right idea here."
    return f"The target move is **{target_san}** (pushing/capturing on {dest})."


def _deterministic_lesson_comment(
    move_san: str,
    opening_name: str,
    is_queen_move: bool,
    was_correct: bool = True,
    sideline_name: Optional[str] = None,
) -> str:
    clean = move_san.replace("+", "").replace("#", "")
    if is_queen_move:
        if clean in ("O-O", "O-O-O"):
            return f"I'll castle ({move_san}) to safeguard the king — classic {opening_name} development."
        if clean in ("e4", "d4", "c4", "e5", "d5", "c5"):
            return f"**{move_san}** stakes a claim in the center in the {opening_name}."
        return f"**{move_san}** — the main line move in the {opening_name}."

    if was_correct:
        if clean in ("O-O", "O-O-O"):
            return f"Clean castling ({move_san})! Your king is tucked away and your rook joins the fight."
        return f"Spot on! **{move_san}** stays right in the heart of the {opening_name}."

    if sideline_name:
        return f"**{move_san}** is playable theory ({sideline_name}), though for our {opening_name} line try another move."
    return f"Not quite the {opening_name} line — give it another look!"


def start_lesson(
    opening_eco: str,
    opening_name: str,
    opening_moves: List[str],
    play_as: str,
) -> Dict[str, Any]:
    dag = get_opening_dag()
    dag.ensure_loaded()
    norm_moves = normalize_san_tokens(" ".join(opening_moves))
    queen_plays_white = play_as == "black"

    if queen_plays_white and norm_moves:
        first_move = norm_moves[0]
        commentary = _deterministic_lesson_comment(
            move_san=first_move,
            opening_name=opening_name,
            is_queen_move=True,
        )
        next_cont = [{"move": norm_moves[1], "opening_name": opening_name}] if len(norm_moves) > 1 else []
        return {
            "queen_move": first_move,
            "commentary": commentary,
            "moves_played": [first_move],
            "target_moves": norm_moves,
            "continuations": next_cont,
            "your_turn": True,
            "lesson_complete": len(norm_moves) <= 1,
        }

    next_cont = [{"move": norm_moves[0], "opening_name": opening_name}] if norm_moves else []
    return {
        "queen_move": None,
        "commentary": f"Let's master the **{opening_name}** ({opening_eco or 'ECO'}). You're White — make the first move!",
        "moves_played": [],
        "target_moves": norm_moves,
        "continuations": next_cont,
        "your_turn": True,
        "lesson_complete": False,
    }


def submit_lesson_move(
    moves_played: List[str],
    user_move: str,
    opening_name: str,
    target_moves: List[str],
    hint_level: int = 1,
) -> Dict[str, Any]:
    dag = get_opening_dag()
    dag.ensure_loaded()

    board = chess.Board()
    canonical_played: List[str] = []
    for san in moves_played:
        move = board.parse_san(san)
        canonical_played.append(board.san(move))
        board.push(move)

    try:
        u_move = board.parse_san(user_move)
        u_san = board.san(u_move)
    except ValueError:
        return {
            "valid": False,
            "hint": "That move isn't legal from this position.",
            "commentary": "Illegal move — try dragging a legal piece.",
            "continuations": dag.get_continuations(canonical_played),
            "queen_move": None,
            "is_sideline": False,
            "lesson_complete": False,
        }

    norm_target = normalize_san_tokens(" ".join(target_moves))
    idx = len(canonical_played)

    # Check if we have an explicit target line (target-scoped validation!)
    if norm_target and idx < len(norm_target):
        expected_san = norm_target[idx]
        expected_move = None
        try:
            expected_move = board.parse_san(expected_san)
            expected_san = board.san(expected_move)
        except ValueError:
            expected_move = None

        if expected_move is not None and u_move == expected_move:
            new_moves = canonical_played + [u_san]
            user_comment = _deterministic_lesson_comment(
                move_san=u_san, opening_name=opening_name, is_queen_move=False, was_correct=True
            )
            if idx + 1 < len(norm_target):
                board.push(u_move)
                q_san_raw = norm_target[idx + 1]
                try:
                    q_move = board.parse_san(q_san_raw)
                    q_san = board.san(q_move)
                except ValueError:
                    q_san = q_san_raw
                new_moves.append(q_san)
                queen_comment = _deterministic_lesson_comment(
                    move_san=q_san, opening_name=opening_name, is_queen_move=True
                )
                done = idx + 2 >= len(norm_target)
                next_cont = (
                    [{"move": norm_target[idx + 2], "opening_name": opening_name}]
                    if not done
                    else []
                )
                return {
                    "valid": True,
                    "user_commentary": user_comment,
                    "queen_move": q_san,
                    "queen_commentary": queen_comment,
                    "moves_played": new_moves,
                    "continuations": next_cont,
                    "lesson_complete": done,
                }
            return {
                "valid": True,
                "user_commentary": user_comment,
                "queen_move": None,
                "queen_commentary": f"Lesson complete! You played the entire **{opening_name}** cleanly.",
                "moves_played": new_moves,
                "continuations": [],
                "lesson_complete": True,
            }

        # Wrong move relative to target line — check if it's a valid sideline in the Zobrist DAG
        cur_edges = dag.zobrist_edges.get(chess.polyglot.zobrist_hash(board), {})
        sideline_name = cur_edges.get(u_san)
        hint = _socratic_hint(expected_san, hint_level)
        commentary = _deterministic_lesson_comment(
            move_san=u_san,
            opening_name=opening_name,
            is_queen_move=False,
            was_correct=False,
            sideline_name=sideline_name,
        )
        return {
            "valid": False,
            "is_sideline": sideline_name is not None,
            "sideline_name": sideline_name,
            "hint": hint,
            "expected_move": expected_san if hint_level >= 3 else None,
            "commentary": commentary,
            "continuations": [{"move": expected_san, "opening_name": opening_name}],
            "queen_move": None,
            "lesson_complete": False,
        }

    # No target line provided — fall back to Zobrist graph continuations
    continuations = dag.get_continuations(canonical_played)
    valid_set = {c["move"] for c in continuations}
    if u_san in valid_set:
        new_moves = canonical_played + [u_san]
        q_conts = dag.get_continuations(new_moves)
        if q_conts:
            q_san = q_conts[0]["move"]
            new_moves.append(q_san)
            return {
                "valid": True,
                "user_commentary": _deterministic_lesson_comment(u_san, opening_name, False, True),
                "queen_move": q_san,
                "queen_commentary": _deterministic_lesson_comment(q_san, opening_name, True),
                "moves_played": new_moves,
                "continuations": dag.get_continuations(new_moves),
                "lesson_complete": len(dag.get_continuations(new_moves)) == 0,
            }
        return {
            "valid": True,
            "user_commentary": _deterministic_lesson_comment(u_san, opening_name, False, True),
            "queen_move": None,
            "queen_commentary": "You reached the end of this opening line!",
            "moves_played": new_moves,
            "continuations": [],
            "lesson_complete": True,
        }

    hint = _socratic_hint(continuations[0]["move"], hint_level) if continuations else "End of book line."
    return {
        "valid": False,
        "hint": hint,
        "commentary": _deterministic_lesson_comment(u_san, opening_name, False, False),
        "continuations": continuations,
        "queen_move": None,
        "lesson_complete": False,
    }


_dag_instance: Optional[OpeningDAG] = None
_dag_lock = threading.Lock()


def get_opening_dag() -> OpeningDAG:
    global _dag_instance
    if _dag_instance is None:
        with _dag_lock:
            if _dag_instance is None:
                _dag_instance = OpeningDAG()
    return _dag_instance
