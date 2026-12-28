"""Dual-backend, thread-safe chess engine service with SQLite caching.

- Uses Stockfish UCI (multipv=2) when available on the system.
- Automatically falls back to QueenEngine-Py (pure-Python Negamax + Alpha-Beta +
  Quiescence Search + MVV-LVA + PeSTO tapered piece-square tables) when Stockfish
  is not installed, so the full app works 100% offline with zero setup.
- Resolves terminal positions (checkmate/stalemate/draw) BEFORE querying any engine,
  eliminating the classic `Mate(+0)` -> `-10000` checkmate-as-blunder bug.
"""
from __future__ import annotations

import logging
import threading
from dataclasses import asdict, dataclass, field
from typing import Any, Dict, List, Optional, Tuple

import chess
import chess.engine
import chess.polyglot

from .. import config, database

logger = logging.getLogger(__name__)

# Classic Rofchade / PeSTO tapered evaluation tables (White's perspective, rank 8 -> rank 1)
_MG_VALUE = {
    chess.PAWN: 82,
    chess.KNIGHT: 337,
    chess.BISHOP: 365,
    chess.ROOK: 477,
    chess.QUEEN: 1025,
    chess.KING: 0,
}
_EG_VALUE = {
    chess.PAWN: 94,
    chess.KNIGHT: 281,
    chess.BISHOP: 297,
    chess.ROOK: 512,
    chess.QUEEN: 936,
    chess.KING: 0,
}
_PHASE_WEIGHT = {
    chess.PAWN: 0,
    chess.KNIGHT: 1,
    chess.BISHOP: 1,
    chess.ROOK: 2,
    chess.QUEEN: 4,
    chess.KING: 0,
}

_MG_PST: Dict[int, Tuple[int, ...]] = {
    chess.PAWN: (
        0, 0, 0, 0, 0, 0, 0, 0,
        98, 134, 61, 95, 68, 126, 34, -11,
        -6, 7, 26, 31, 65, 56, 25, -20,
        -14, 13, 6, 21, 23, 12, 17, -23,
        -27, -2, -5, 12, 17, 6, 10, -25,
        -26, -4, -4, -10, 3, 3, 33, -12,
        -35, -1, -20, -23, -15, 24, 38, -22,
        0, 0, 0, 0, 0, 0, 0, 0,
    ),
    chess.KNIGHT: (
        -167, -89, -34, -49, 61, -97, -15, -107,
        -73, -41, 72, 36, 23, 62, 7, -17,
        -47, 60, 37, 65, 84, 129, 73, 44,
        -9, 17, 19, 53, 37, 69, 18, 22,
        -13, 4, 16, 13, 28, 19, 21, -8,
        -23, -9, 12, 10, 19, 17, 25, -16,
        -29, -53, -12, -3, -1, 18, -14, -19,
        -105, -21, -58, -33, -17, -28, -19, -23,
    ),
    chess.BISHOP: (
        -29, 4, -82, -37, -25, -42, 7, -8,
        -26, 16, -18, -13, 30, 59, 18, -47,
        -16, 37, 43, 40, 35, 50, 37, -2,
        -4, 5, 19, 50, 37, 37, 7, -2,
        -6, 13, 13, 26, 34, 12, 10, 4,
        0, 15, 15, 15, 14, 27, 18, 10,
        4, 15, 16, 0, 7, 21, 33, 1,
        -33, -3, -14, -21, -13, -12, -39, -21,
    ),
    chess.ROOK: (
        32, 42, 32, 51, 63, 9, 31, 43,
        27, 32, 58, 62, 80, 67, 26, 44,
        -5, 19, 26, 36, 17, 45, 61, 16,
        -24, -11, 7, 26, 24, 35, -8, -20,
        -36, -26, -12, -1, 9, -7, 6, -23,
        -45, -25, -16, -17, 3, 0, -5, -33,
        -44, -16, -20, -9, -1, 11, -6, -71,
        -19, -13, 1, 17, 16, 7, -37, -26,
    ),
    chess.QUEEN: (
        -28, 0, 29, 12, 59, 44, 43, 45,
        -24, -39, -5, 1, -16, 57, 28, 54,
        -13, -17, 7, 8, 29, 56, 47, 57,
        -27, -27, -16, -16, -1, 17, -2, 1,
        -9, -26, -9, -10, -2, -4, 3, -3,
        -14, 2, -11, -2, -5, 2, 14, 5,
        -35, -8, 11, 2, 8, 15, -3, 1,
        -1, -18, -9, 10, -15, -25, -31, -50,
    ),
    chess.KING: (
        -65, 23, 16, -15, -56, -34, 2, 13,
        29, -1, -20, -7, -8, -4, -38, -29,
        -9, 24, 2, -16, -20, 6, 22, -22,
        -17, -20, -12, -27, -30, -25, -14, -36,
        -49, -1, -27, -39, -46, -44, -33, -51,
        -14, -14, -22, -46, -44, -30, -15, -27,
        1, 7, -8, -64, -43, -16, 9, 8,
        -15, 36, 12, -54, 8, -28, 24, 14,
    ),
}

_EG_PST: Dict[int, Tuple[int, ...]] = {
    chess.PAWN: (
        0, 0, 0, 0, 0, 0, 0, 0,
        178, 173, 158, 134, 147, 132, 165, 187,
        94, 100, 85, 67, 56, 53, 82, 84,
        32, 24, 13, 5, -2, 4, 17, 17,
        13, 9, -3, -7, -7, -8, 3, -1,
        4, 7, -6, 1, 0, -5, -1, -8,
        13, 8, 8, 10, 13, 0, 2, -7,
        0, 0, 0, 0, 0, 0, 0, 0,
    ),
    chess.KNIGHT: (
        -58, -38, -13, -28, -31, -27, -63, -99,
        -25, -8, -25, -2, -9, -25, -24, -52,
        -24, -20, 10, 9, -1, -9, -19, -41,
        -17, 3, 22, 22, 22, 11, 8, -18,
        -18, -6, 16, 25, 16, 17, 4, -18,
        -23, -3, -1, 15, 10, -3, -20, -22,
        -42, -20, -10, -5, -2, -20, -23, -44,
        -29, -51, -23, -15, -22, -18, -50, -64,
    ),
    chess.BISHOP: (
        -14, -21, -11, -8, -7, -9, -17, -24,
        -8, -4, 7, -12, -3, -13, -4, -14,
        2, -8, 0, -1, -2, 6, 0, 4,
        -3, 9, 12, 9, 14, 10, 3, 2,
        -6, 3, 13, 19, 7, 10, -3, -9,
        -12, -3, 8, 10, 13, 3, -7, -15,
        -14, -18, -7, -1, 4, -9, -15, -27,
        -23, -9, -23, -5, -9, -16, -5, -17,
    ),
    chess.ROOK: (
        13, 10, 18, 15, 12, 12, 8, 5,
        11, 13, 13, 11, -3, 3, 8, 3,
        7, 7, 7, 5, 4, -3, -5, -3,
        4, 3, 13, 1, 2, 1, -1, 2,
        3, 5, 8, 4, -5, -6, -8, -11,
        -4, 0, -5, -1, -7, -12, -8, -16,
        -6, -6, 0, 2, -9, -9, -11, -3,
        -9, 2, 3, -1, -5, -13, 4, -20,
    ),
    chess.QUEEN: (
        -9, 22, 22, 27, 27, 19, 10, 20,
        -17, 20, 32, 41, 58, 25, 30, 0,
        -20, 6, 9, 49, 47, 35, 19, 9,
        3, 22, 24, 45, 57, 40, 57, 36,
        -18, 28, 19, 47, 31, 34, 39, 23,
        -16, -27, 15, 6, 9, 17, 10, 5,
        -22, -23, -30, -16, -16, -23, -36, -32,
        -33, -28, -22, -43, -5, -32, -20, -41,
    ),
    chess.KING: (
        -74, -35, -18, -18, -11, 15, 4, -17,
        -12, 17, 14, 17, 17, 38, 23, 11,
        10, 17, 23, 15, 20, 45, 44, 13,
        -8, 22, 24, 27, 26, 33, 26, 3,
        -18, -4, 21, 24, 27, 23, 9, -11,
        -19, -3, 11, 21, 23, 16, 7, -9,
        -27, -11, 4, 13, 14, 4, -5, -17,
        -53, -34, -21, -11, -28, -14, -24, -43,
    ),
}

_MATE_SCORE = 30_000


@dataclass
class MultiPVLine:
    move_uci: str
    eval_cp: Optional[int]
    mate_in: Optional[int]
    pv_uci: List[str] = field(default_factory=list)


@dataclass
class EngineEval:
    eval_cp: Optional[int]  # White perspective; None when forced mate
    mate_in: Optional[int]  # White perspective signed plies/moves (+N White mates, -N Black mates)
    best_move_uci: Optional[str]
    pv_uci: List[str]
    multipv: List[Dict[str, Any]]
    depth: int
    engine_name: str
    is_checkmate: bool = False
    is_draw: bool = False
    winner: Optional[str] = None

    def eval_str(self) -> str:
        if self.is_checkmate:
            return "1-0 (#)" if self.winner == "white" else "0-1 (#)"
        if self.is_draw:
            return "0.00"
        if self.mate_in is not None:
            return f"M{self.mate_in}" if self.mate_in > 0 else f"-M{abs(self.mate_in)}"
        cp = 0 if self.eval_cp is None else self.eval_cp
        return f"{cp / 100.0:+.2f}"

    def display_cp(self) -> int:
        if self.is_checkmate:
            return 10000 if self.winner == "white" else -10000
        if self.is_draw:
            return 0
        if self.mate_in is not None:
            return 10000 if self.mate_in > 0 else -10000
        return int(self.eval_cp or 0)


def _terminal_eval(board: chess.Board, engine_name: str, depth: int) -> Optional[EngineEval]:
    if board.is_checkmate():
        winner = "black" if board.turn == chess.WHITE else "white"
        mate_in = -1 if winner == "black" else 1
        return EngineEval(
            eval_cp=None,
            mate_in=mate_in,
            best_move_uci=None,
            pv_uci=[],
            multipv=[],
            depth=depth,
            engine_name=engine_name,
            is_checkmate=True,
            winner=winner,
        )
    if board.is_stalemate() or board.is_insufficient_material() or board.is_fifty_moves():
        return EngineEval(
            eval_cp=0,
            mate_in=None,
            best_move_uci=None,
            pv_uci=[],
            multipv=[],
            depth=depth,
            engine_name=engine_name,
            is_draw=True,
        )
    return None


def _pesto_eval_white(board: chess.Board) -> int:
    """Static tapered PeSTO evaluation from White's perspective in centipawns."""
    mg_w = mg_b = eg_w = eg_b = phase = 0
    for sq, piece in board.piece_map().items():
        pt = piece.piece_type
        phase += _PHASE_WEIGHT[pt]
        # PST is indexed rank 8 -> rank 1 for White; flip vertically for White sq index
        if piece.color == chess.WHITE:
            idx = chess.square_mirror(sq)
            mg_w += _MG_VALUE[pt] + _MG_PST[pt][idx]
            eg_w += _EG_VALUE[pt] + _EG_PST[pt][idx]
        else:
            mg_b += _MG_VALUE[pt] + _MG_PST[pt][sq]
            eg_b += _EG_VALUE[pt] + _EG_PST[pt][sq]

    # Small bishop pair bonus
    if len(board.pieces(chess.BISHOP, chess.WHITE)) >= 2:
        mg_w += 30
        eg_w += 45
    if len(board.pieces(chess.BISHOP, chess.BLACK)) >= 2:
        mg_b += 30
        eg_b += 45

    mg_phase = min(24, phase)
    eg_phase = 24 - mg_phase
    mg_score = mg_w - mg_b
    eg_score = eg_w - eg_b
    return (mg_score * mg_phase + eg_score * eg_phase) // 24


def _mvv_lva_score(board: chess.Board, move: chess.Move) -> int:
    score = 0
    if board.is_capture(move):
        if board.is_en_passant(move):
            victim_val = 100
        else:
            victim = board.piece_at(move.to_square)
            victim_val = _MG_VALUE.get(victim.piece_type, 100) if victim else 100
        attacker = board.piece_at(move.from_square)
        attacker_val = _MG_VALUE.get(attacker.piece_type, 100) if attacker else 100
        score += 10_000 + victim_val * 10 - attacker_val
    if move.promotion:
        score += 8_000 + _MG_VALUE.get(move.promotion, 0)
    if board.gives_check(move):
        score += 1_500
    return score


class FallbackChessEngine:
    """Fast pure-Python Alpha-Beta + Quiescence + PeSTO chess engine."""

    name = "QueenEngine-Py (PeSTO Alpha-Beta)"

    def __init__(self, max_q_depth: int = 2):
        self.max_q_depth = max_q_depth

    def _evaluate_stm(self, board: chess.Board) -> int:
        white_cp = _pesto_eval_white(board)
        return white_cp if board.turn == chess.WHITE else -white_cp

    def _quiesce(self, board: chess.Board, alpha: int, beta: int, q_left: int) -> int:
        stand_pat = self._evaluate_stm(board)
        if stand_pat >= beta:
            return beta
        if stand_pat > alpha:
            alpha = stand_pat
        if q_left <= 0:
            return alpha

        captures = [m for m in board.legal_moves if board.is_capture(m) or m.promotion]
        captures.sort(key=lambda m: _mvv_lva_score(board, m), reverse=True)
        for move in captures:
            board.push(move)
            score = -self._quiesce(board, -beta, -alpha, q_left - 1)
            board.pop()
            if score >= beta:
                return beta
            if score > alpha:
                alpha = score
        return alpha

    def _negamax(
        self,
        board: chess.Board,
        depth: int,
        alpha: int,
        beta: int,
        ply: int,
    ) -> Tuple[int, List[chess.Move]]:
        if board.is_checkmate():
            return -(_MATE_SCORE - ply), []
        if board.is_stalemate() or board.is_insufficient_material() or board.is_fifty_moves():
            return 0, []
        if depth <= 0:
            return self._quiesce(board, alpha, beta, self.max_q_depth), []

        moves = list(board.legal_moves)
        moves.sort(key=lambda m: _mvv_lva_score(board, m), reverse=True)

        best_score = -_MATE_SCORE - 1
        best_pv: List[chess.Move] = []
        for move in moves:
            board.push(move)
            score, child_pv = self._negamax(board, depth - 1, -beta, -alpha, ply + 1)
            score = -score
            board.pop()
            if score > best_score:
                best_score = score
                best_pv = [move] + child_pv
            if score > alpha:
                alpha = score
            if alpha >= beta:
                break
        return best_score, best_pv

    def _stm_to_white_score(self, score_stm: int, side_is_white: bool) -> Tuple[Optional[int], Optional[int]]:
        if abs(score_stm) >= _MATE_SCORE - 100:
            plies_to_mate = _MATE_SCORE - abs(score_stm)
            moves_to_mate = max(1, (plies_to_mate + 1) // 2)
            mate_white = moves_to_mate if score_stm > 0 else -moves_to_mate
            if not side_is_white:
                mate_white = -mate_white
            return None, mate_white
        cp_white = score_stm if side_is_white else -score_stm
        return int(cp_white), None

    def analyse(self, board: chess.Board, depth: int = 2, multipv: int = 2) -> EngineEval:
        # Cap fallback search depth for fast interactive responsiveness
        search_depth = max(1, min(config.FALLBACK_DEPTH, depth))
        terminal = _terminal_eval(board, self.name, search_depth)
        if terminal:
            return terminal

        work = board.copy(stack=False)
        side_is_white = work.turn == chess.WHITE
        moves = list(work.legal_moves)
        moves.sort(key=lambda m: _mvv_lva_score(work, m), reverse=True)

        # Evaluate every root move with tight MultiPV alpha-beta lower bound for top K
        top_k = max(1, multipv)
        scored: List[Tuple[int, chess.Move, List[chess.Move]]] = []
        top_scores: List[int] = []
        for move in moves:
            work.push(move)
            # Once we have top_k candidate scores, tighten alpha to the kth best minus margin
            if len(top_scores) >= top_k:
                kth_best = sorted(top_scores, reverse=True)[top_k - 1]
                alpha_bound = -_MATE_SCORE - 1
                beta_bound = -(kth_best - 1)
            else:
                alpha_bound = -_MATE_SCORE - 1
                beta_bound = _MATE_SCORE + 1
            child_score, child_pv = self._negamax(
                work,
                search_depth - 1,
                alpha_bound,
                beta_bound,
                1,
            )
            score = -child_score
            work.pop()
            top_scores.append(score)
            scored.append((score, move, [move] + child_pv))

        scored.sort(key=lambda item: item[0], reverse=True)
        lines: List[Dict[str, Any]] = []
        for score_stm, move, pv_moves in scored[: max(1, multipv)]:
            eval_cp, mate_in = self._stm_to_white_score(score_stm, side_is_white)
            lines.append(
                asdict(
                    MultiPVLine(
                        move_uci=move.uci(),
                        eval_cp=eval_cp,
                        mate_in=mate_in,
                        pv_uci=[m.uci() for m in pv_moves[:6]],
                    )
                )
            )

        top = lines[0]
        return EngineEval(
            eval_cp=top["eval_cp"],
            mate_in=top["mate_in"],
            best_move_uci=top["move_uci"],
            pv_uci=top["pv_uci"],
            multipv=lines,
            depth=search_depth,
            engine_name=self.name,
        )


def _extract_uci_score(score_obj: Optional[chess.engine.PovScore]) -> Tuple[Optional[int], Optional[int]]:
    """Extract (eval_cp, mate_in) strictly from White's perspective."""
    if score_obj is None:
        return 0, None
    white_score = score_obj.white()
    if white_score.is_mate():
        mate_val = white_score.mate()
        if mate_val is None or mate_val == 0:
            # Handle MateGiven safely via comparison against Cp(0)
            return None, (1 if white_score > chess.engine.Cp(0) else -1)
        return None, int(mate_val)
    return int(white_score.score() or 0), None


class EngineService:
    """Thread-safe UCI Stockfish wrapper with transparent fallback & SQLite caching."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._sf_path: Optional[str] = config.detect_stockfish_path()
        self._sf_engine: Optional[chess.engine.SimpleEngine] = None
        self._sf_name: Optional[str] = None
        self._fallback = FallbackChessEngine()

    @property
    def stockfish_available(self) -> bool:
        return self._sf_path is not None

    @property
    def engine_name(self) -> str:
        if self._sf_name:
            return self._sf_name
        if self._sf_path:
            return "Stockfish (UCI)"
        return self._fallback.name

    def _ensure_stockfish(self) -> Optional[chess.engine.SimpleEngine]:
        if not self._sf_path:
            return None
        if self._sf_engine is None:
            try:
                eng = chess.engine.SimpleEngine.popen_uci(self._sf_path)
                self._sf_engine = eng
                self._sf_name = eng.id.get("name", "Stockfish")
                logger.info("Started Stockfish engine: %s (%s)", self._sf_name, self._sf_path)
            except Exception as exc:
                logger.warning("Stockfish failed to start (%s); using QueenEngine-Py fallback.", exc)
                self._sf_path = None
                self._sf_engine = None
        return self._sf_engine

    def _cache_key(self, board: chess.Board, depth: int, engine_name: str, multipv: int) -> str:
        zhash = chess.polyglot.zobrist_hash(board)
        return f"{engine_name}|d={depth}|mpv={multipv}|{zhash:016x}"

    def analyse(
        self,
        board: chess.Board,
        depth: int = config.DEFAULT_DEPTH,
        multipv: int = 2,
        use_cache: bool = True,
    ) -> EngineEval:
        bounded_depth = max(config.MIN_DEPTH, min(config.MAX_DEPTH, int(depth)))
        mpv = max(1, min(3, int(multipv)))

        # Always resolve terminal positions BEFORE calling any engine or cache
        terminal = _terminal_eval(board, self.engine_name, bounded_depth)
        if terminal:
            return terminal

        with self._lock:
            sf = self._ensure_stockfish()
            active_name = self._sf_name or self._fallback.name if sf else self._fallback.name
            effective_depth = bounded_depth if sf else min(config.FALLBACK_DEPTH, bounded_depth)
            key = self._cache_key(board, effective_depth, active_name, mpv)

            if use_cache:
                cached = database.get_cached_analysis(key)
                if cached:
                    return EngineEval(
                        eval_cp=cached["eval_cp"],
                        mate_in=cached["mate_in"],
                        best_move_uci=cached["pv_uci"][0] if cached["pv_uci"] else None,
                        pv_uci=cached["pv_uci"],
                        multipv=cached["multipv"],
                        depth=cached["depth"],
                        engine_name=cached["engine_name"],
                    )

            result: Optional[EngineEval] = None
            if sf is not None:
                try:
                    raw_infos = sf.analyse(
                        board,
                        chess.engine.Limit(depth=effective_depth),
                        multipv=mpv,
                    )
                    if not isinstance(raw_infos, list):
                        raw_infos = [raw_infos]
                    lines: List[Dict[str, Any]] = []
                    for info in raw_infos:
                        pv = info.get("pv") or []
                        eval_cp, mate_in = _extract_uci_score(info.get("score"))
                        lines.append(
                            asdict(
                                MultiPVLine(
                                    move_uci=pv[0].uci() if pv else "",
                                    eval_cp=eval_cp,
                                    mate_in=mate_in,
                                    pv_uci=[m.uci() for m in pv[:6]],
                                )
                            )
                        )
                    if lines:
                        top = lines[0]
                        result = EngineEval(
                            eval_cp=top["eval_cp"],
                            mate_in=top["mate_in"],
                            best_move_uci=top["move_uci"] or None,
                            pv_uci=top["pv_uci"],
                            multipv=lines,
                            depth=int(raw_infos[0].get("depth", effective_depth)),
                            engine_name=active_name,
                        )
                except (chess.engine.EngineTerminatedError, chess.engine.EngineError, OSError) as exc:
                    logger.warning("Stockfish error (%s); restarting/falling back.", exc)
                    try:
                        sf.quit()
                    except Exception:
                        pass
                    self._sf_engine = None
                    result = None

            if result is None:
                result = self._fallback.analyse(board, depth=effective_depth, multipv=mpv)

            if use_cache and result.best_move_uci:
                try:
                    database.put_cached_analysis(
                        cache_key=key,
                        fen=board.fen(),
                        depth=result.depth,
                        engine_name=result.engine_name,
                        eval_cp=result.eval_cp,
                        mate_in=result.mate_in,
                        pv_uci=result.pv_uci,
                        multipv=result.multipv,
                    )
                except Exception as exc:
                    logger.debug("Cache write skipped: %s", exc)

            return result

    def close(self) -> None:
        with self._lock:
            if self._sf_engine is not None:
                try:
                    self._sf_engine.quit()
                except Exception:
                    pass
                self._sf_engine = None


_engine_service: Optional[EngineService] = None
_service_lock = threading.Lock()


def get_engine_service() -> EngineService:
    global _engine_service
    if _engine_service is None:
        with _service_lock:
            if _engine_service is None:
                _engine_service = EngineService()
    return _engine_service


def close_engine_service() -> None:
    global _engine_service
    with _service_lock:
        if _engine_service is not None:
            _engine_service.close()
            _engine_service = None
