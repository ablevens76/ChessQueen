"""Single-pass scientific game review, grounded summary generator, and personal puzzle miner."""
from __future__ import annotations

import hashlib
import io
import logging
import re
from typing import Any, Dict, List, Optional

import chess
import chess.pgn
import httpx

from .. import config, database
from . import chess_math, engine as engine_mod, openings_dag, tactics

logger = logging.getLogger(__name__)

_CLK_RE = re.compile(r"\[%clk\s+(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)\]")


def _parse_clock_seconds(comment: str) -> Optional[float]:
    if not comment:
        return None
    m = _CLK_RE.search(comment)
    if not m:
        return None
    hours = int(m.group(1) or 0)
    minutes = int(m.group(2))
    seconds = float(m.group(3))
    return round(hours * 3600 + minutes * 60 + seconds, 1)


def _empty_stats() -> Dict[str, int]:
    return {
        "book": 0,
        "forced": 0,
        "brilliant": 0,
        "great": 0,
        "best": 0,
        "excellent": 0,
        "good": 0,
        "inaccuracy": 0,
        "mistake": 0,
        "blunder": 0,
    }


def _try_ollama_summary(prompt: str) -> Optional[str]:
    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.post(
                f"{config.OLLAMA_URL}/api/generate",
                json={
                    "model": config.OLLAMA_MODEL,
                    "prompt": prompt,
                    "system": (
                        "You are The Queen, a sharp, encouraging chess coach. "
                        "Write 2-3 crisp sentences using ONLY the verified facts provided. "
                        "Never invent moves or openings."
                    ),
                    "stream": False,
                    "options": {"temperature": 0.5, "num_ctx": 2048},
                },
            )
            if resp.status_code == 200:
                text = (resp.json().get("response") or "").strip()
                if text:
                    return text
    except Exception:
        pass
    return None


def _build_grounded_summary(
    white_name: str,
    black_name: str,
    white_acc: float,
    black_acc: float,
    white_rating: Dict[str, Any],
    black_rating: Dict[str, Any],
    white_stats: Dict[str, int],
    black_stats: Dict[str, int],
    opening_name: Optional[str],
    turning_point: Optional[Dict[str, Any]],
) -> str:
    opener_phrase = f" in the {opening_name}" if opening_name else ""
    if white_acc >= black_acc + 3.0:
        leader = f"{white_name} controlled the game{opener_phrase} ({white_acc:.1f}% vs {black_acc:.1f}% accuracy)."
    elif black_acc >= white_acc + 3.0:
        leader = f"{black_name} outplayed {white_name}{opener_phrase} ({black_acc:.1f}% vs {white_acc:.1f}% accuracy)."
    else:
        leader = f"Tight battle{opener_phrase} between {white_name} ({white_acc:.1f}%) and {black_name} ({black_acc:.1f}%)."

    tp_phrase = ""
    if turning_point:
        move_no = (turning_point["move_index"] // 2) + 1
        dots = "." if turning_point["is_white"] else "..."
        best_alt = f" instead of {turning_point['best_move']}" if turning_point.get("best_move") else ""
        tp_phrase = (
            f" Key turning point: {move_no}{dots}{turning_point['move']} "
            f"(-{turning_point['win_loss']:.1f}% Win%{best_alt})."
        )

    blunder_phrase = (
        f" Blunders: {white_name} {white_stats['blunder']}, {black_name} {black_stats['blunder']}."
    )
    return f"{leader}{tp_phrase}{blunder_phrase}"


def analyze_full_game(
    pgn_text: str,
    white_name: str = "White",
    black_name: str = "Black",
    depth: int = config.DEFAULT_DEPTH,
    game_id: Optional[str] = None,
    force: bool = False,
    white_elo: Optional[int] = None,
    black_elo: Optional[int] = None,
) -> Dict[str, Any]:
    """Single-pass scientific game review with caching and automatic puzzle mining."""
    if game_id and not force:
        cached = database.get_cached_game_review(game_id, min_depth=1)
        if cached:
            return cached

    game = chess.pgn.read_game(io.StringIO(pgn_text))
    if game is None:
        raise ValueError("Could not parse PGN text.")

    # Pull PGN Elo headers if not explicitly passed
    if white_elo is None:
        try:
            white_elo = int(game.headers.get("WhiteElo", ""))
        except ValueError:
            white_elo = None
    if black_elo is None:
        try:
            black_elo = int(game.headers.get("BlackElo", ""))
        except ValueError:
            black_elo = None

    nodes = list(game.mainline())
    if not nodes:
        raise ValueError("PGN contains no moves.")
    if len(nodes) > config.MAX_MOVES * 2:
        raise ValueError(f"Game exceeds maximum supported length of {config.MAX_MOVES} full moves.")

    # Collect SAN list for Zobrist opening detection
    board = game.board()
    san_list: List[str] = []
    for node in nodes:
        move = node.move
        if move is None:
            continue
        san_list.append(board.san(move))
        board.push(move)

    dag = openings_dag.get_opening_dag()
    opening_info = dag.detect_opening(san_list)
    book_end_idx = opening_info["book_end_index"]
    opening_name = opening_info["name"]
    eco = opening_info["eco"]

    eng = engine_mod.get_engine_service()
    board = game.board()

    # Single-pass evaluation: evaluate P_0 once, then reuse eval_after[i-1] as eval_before[i]
    eval_before = eng.analyse(board, depth=depth, multipv=2)
    results: List[Dict[str, Any]] = []
    puzzles_created = 0

    white_stats = _empty_stats()
    black_stats = _empty_stats()
    white_accs_all: List[float] = []
    black_accs_all: List[float] = []
    white_wins_before_all: List[float] = []
    black_wins_before_all: List[float] = []
    white_accs_nb: List[float] = []
    black_accs_nb: List[float] = []
    white_wins_nb: List[float] = []
    black_wins_nb: List[float] = []
    white_cpls_nb: List[int] = []
    black_cpls_nb: List[int] = []

    phase_acc: Dict[str, Dict[str, List[float]]] = {
        "opening": {"white": [], "black": []},
        "middlegame": {"white": [], "black": []},
        "endgame": {"white": [], "black": []},
    }

    turning_point: Optional[Dict[str, Any]] = None

    for idx, node in enumerate(nodes):
        move = node.move
        if move is None:
            continue

        is_white = board.turn == chess.WHITE
        fen_before = board.fen()
        phase = tactics.detect_game_phase(board)
        legal_count = board.legal_moves.count()
        move_san = board.san(move)
        move_uci = move.uci()
        clock_secs = _parse_clock_seconds(node.comment)
        is_book = idx <= book_end_idx

        # Win% before move (mover perspective)
        win_before = chess_math.score_to_win_percent(
            eval_before.eval_cp, eval_before.mate_in, for_white=is_white
        )
        # MultiPV gap (top line vs second-best line from mover perspective)
        multipv_gap = 0.0
        if len(eval_before.multipv) >= 2:
            w1 = chess_math.score_to_win_percent(
                eval_before.multipv[0].get("eval_cp"),
                eval_before.multipv[0].get("mate_in"),
                for_white=is_white,
            )
            w2 = chess_math.score_to_win_percent(
                eval_before.multipv[1].get("eval_cp"),
                eval_before.multipv[1].get("mate_in"),
                for_white=is_white,
            )
            multipv_gap = round(max(0.0, w1 - w2), 2)

        best_move_uci = eval_before.best_move_uci
        best_move_san = None
        best_pv_san = tactics.pv_uci_to_san(board, eval_before.pv_uci, limit=4)
        if best_move_uci:
            try:
                bm = chess.Move.from_uci(best_move_uci)
                if bm in board.legal_moves:
                    best_move_san = board.san(bm)
            except ValueError:
                best_move_san = None

        is_sacrifice = tactics.is_sacrifice_move(board, move)
        is_best = best_move_uci == move_uci

        # Compute motifs before pushing
        motifs = tactics.detect_move_motifs(board, move, best_pv_san)

        # Keep board copy for commentary before pushing
        board_before_copy = board.copy(stack=False)

        board.push(move)
        fen_after = board.fen()

        # Single-pass: evaluate P_{idx+1} once
        eval_after = eng.analyse(board, depth=depth, multipv=2)

        # Resolve terminal checkmate explicitly so mate delivered ALWAYS = 100.0% Win%!
        if eval_after.is_checkmate:
            mover_won = (eval_after.winner == "white" and is_white) or (
                eval_after.winner == "black" and not is_white
            )
            win_after = 100.0 if mover_won else 0.0
            cp_loss = 0 if mover_won else 1000
        elif eval_after.is_draw:
            win_after = 50.0
            cp_before_m = eval_before.display_cp() if is_white else -eval_before.display_cp()
            cp_loss = max(0, min(1000, cp_before_m))
        else:
            win_after = chess_math.score_to_win_percent(
                eval_after.eval_cp, eval_after.mate_in, for_white=is_white
            )
            if is_best:
                cp_loss = 0
            else:
                cp_b = eval_before.display_cp() if is_white else -eval_before.display_cp()
                cp_a = eval_after.display_cp() if is_white else -eval_after.display_cp()
                # Clamp to prevent mate scores from dominating ACPL
                cp_loss = int(max(0, min(1000, cp_b - cp_a)))

        win_loss = round(max(0.0, win_before - win_after), 2)
        allowed_mate = (
            eval_after.mate_in is not None
            and ((is_white and eval_after.mate_in < 0) or (not is_white and eval_after.mate_in > 0))
            and not (
                eval_before.mate_in is not None
                and ((is_white and eval_before.mate_in < 0) or (not is_white and eval_before.mate_in > 0))
            )
        )

        # If player played the exact top engine move, ensure accuracy isn't penalized by horizon variance
        effective_win_after = max(win_before, win_after) if (is_best or eval_after.is_checkmate) else win_after
        acc = 100.0 if is_book else chess_math.move_accuracy(win_before, effective_win_after)

        classification, symbol = chess_math.classify_move(
            win_before=win_before,
            win_after=effective_win_after,
            is_best_move=is_best,
            multipv_gap=multipv_gap,
            is_sacrifice=is_sacrifice,
            is_book=is_book,
            is_forced=(legal_count == 1),
            allowed_forced_mate=allowed_mate,
        )

        refutation_pv_san = (
            tactics.pv_uci_to_san(board, eval_after.pv_uci, limit=3)
            if classification in ("inaccuracy", "mistake", "blunder")
            else []
        )

        commentary = tactics.explain_move_counterfactual(
            board_before=board_before_copy,
            move=move,
            move_san=move_san,
            classification=classification,
            win_loss=win_loss,
            best_move_san=best_move_san,
            best_pv_san=best_pv_san,
            refutation_pv_san=refutation_pv_san,
            is_book=is_book,
            opening_name=opening_name,
            motifs=motifs,
        )

        # Accumulate metrics
        side_key = "white" if is_white else "black"
        phase_acc[phase][side_key].append(acc)
        if is_white:
            white_stats[classification] += 1
            white_accs_all.append(acc)
            white_wins_before_all.append(win_before)
            if not is_book:
                white_accs_nb.append(acc)
                white_wins_nb.append(win_before)
                white_cpls_nb.append(cp_loss)
        else:
            black_stats[classification] += 1
            black_accs_all.append(acc)
            black_wins_before_all.append(win_before)
            if not is_book:
                black_accs_nb.append(acc)
                black_wins_nb.append(win_before)
                black_cpls_nb.append(cp_loss)

        move_record = {
            "move_index": idx,
            "move": move_san,
            "move_uci": move_uci,
            "is_white": is_white,
            "phase": phase,
            "eval_before": eval_before.display_cp(),
            "eval_after": eval_after.display_cp(),
            "mate_before": eval_before.mate_in,
            "mate_after": eval_after.mate_in,
            "win_before": round(win_before, 1),
            "win_after": round(win_after, 1),
            "win_loss": win_loss,
            "cp_loss": cp_loss,
            "accuracy": acc,
            "classification": classification,
            "emoji": symbol,
            "best_move": best_move_san if best_move_san != move_san else None,
            "best_move_uci": best_move_uci if best_move_uci != move_uci else None,
            "multipv_gap": multipv_gap,
            "pv_san": best_pv_san if best_move_san != move_san else refutation_pv_san,
            "motifs": motifs,
            "clock_seconds": clock_secs,
            "is_book": is_book,
            "fen_before": fen_before,
            "fen_after": fen_after,
            "commentary": commentary,
        }
        results.append(move_record)

        if not is_book and (turning_point is None or win_loss > turning_point["win_loss"]):
            if win_loss >= 8.0:
                turning_point = move_record

        # Auto-mine personal puzzles from serious mistakes/blunders with a clear best move
        if (
            game_id
            and not is_book
            and classification in ("mistake", "blunder")
            and best_move_uci
            and best_move_san
            and best_move_uci != move_uci
            and win_loss >= 12.0
        ):
            pid = hashlib.sha1(f"{game_id}:{idx}:{best_move_uci}".encode("utf-8")).hexdigest()[:16]
            primary_motif = motifs[0] if motifs else ("hanging_piece" if "hanging_piece" in comment_motif_hints(commentary) else "tactics")
            created = database.upsert_puzzle(
                {
                    "id": pid,
                    "game_id": game_id,
                    "fen": fen_before,
                    "best_move_uci": best_move_uci,
                    "best_move_san": best_move_san,
                    "played_move_san": move_san,
                    "motif": primary_motif,
                    "win_loss": win_loss,
                    "side": side_key,
                }
            )
            if created:
                puzzles_created += 1

        # Advance single-pass state
        eval_before = eval_after

    white_accuracy = chess_math.game_accuracy(white_wins_before_all, white_accs_all)
    black_accuracy = chess_math.game_accuracy(black_wins_before_all, black_accs_all)
    white_rating_detail = chess_math.estimate_performance_rating(
        white_accs_nb, white_cpls_nb, opponent_elo=black_elo, win_percents_before=white_wins_nb
    )
    black_rating_detail = chess_math.estimate_performance_rating(
        black_accs_nb, black_cpls_nb, opponent_elo=white_elo, win_percents_before=black_wins_nb
    )
    white_avg_cpl = round(sum(white_cpls_nb) / len(white_cpls_nb), 1) if white_cpls_nb else 0.0
    black_avg_cpl = round(sum(black_cpls_nb) / len(black_cpls_nb), 1) if black_cpls_nb else 0.0

    phase_summary: Dict[str, Dict[str, Optional[float]]] = {}
    for ph in ("opening", "middlegame", "endgame"):
        w_vals = phase_acc[ph]["white"]
        b_vals = phase_acc[ph]["black"]
        phase_summary[ph] = {
            "white": round(sum(w_vals) / len(w_vals), 1) if w_vals else None,
            "black": round(sum(b_vals) / len(b_vals), 1) if b_vals else None,
        }

    grounded_summary = _build_grounded_summary(
        white_name=white_name,
        black_name=black_name,
        white_acc=white_accuracy,
        black_acc=black_accuracy,
        white_rating=white_rating_detail,
        black_rating=black_rating_detail,
        white_stats=white_stats,
        black_stats=black_stats,
        opening_name=opening_name,
        turning_point=turning_point,
    )

    ollama_prompt = (
        f"Facts:\n{grounded_summary}\n"
        f"White rating estimate: ~{white_rating_detail['rating']} (±{white_rating_detail['ci']})\n"
        f"Black rating estimate: ~{black_rating_detail['rating']} (±{black_rating_detail['ci']})\n"
        "Rewrite these verified facts in 2-3 natural, encouraging sentences."
    )
    queen_summary = _try_ollama_summary(ollama_prompt) or grounded_summary

    summary = {
        "white_rating": white_rating_detail["rating"],
        "black_rating": black_rating_detail["rating"],
        "white_rating_detail": white_rating_detail,
        "black_rating_detail": black_rating_detail,
        "white_accuracy": white_accuracy,
        "black_accuracy": black_accuracy,
        "white_stats": white_stats,
        "black_stats": black_stats,
        "white_avg_cpl": white_avg_cpl,
        "black_avg_cpl": black_avg_cpl,
        "eco": eco,
        "opening_name": opening_name,
        "book_end_index": book_end_idx,
        "phase_accuracy": phase_summary,
        "turning_point_index": turning_point["move_index"] if turning_point else None,
        "engine_name": eng.engine_name,
        "puzzles_created": puzzles_created,
        "queen_summary": queen_summary,
    }

    payload = {"moves": results, "summary": summary, "cached": False}
    if game_id:
        database.save_game_review(game_id, depth, eng.engine_name, payload)
    return payload


def comment_motif_hints(commentary: str) -> List[str]:
    out = []
    if "vulnerable" in commentary.lower():
        out.append("hanging_piece")
    return out
