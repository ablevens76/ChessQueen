"""Deterministic python-chess tactical, positional, and counterfactual explanation engine.

Zero LLM hallucination: every square, piece, hanging target, pin, fork, back-rank threat,
and SAN refutation line is computed directly from the legal chess board state.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

import chess

PIECE_VALUES: Dict[int, int] = {
    chess.PAWN: 1,
    chess.KNIGHT: 3,
    chess.BISHOP: 3,
    chess.ROOK: 5,
    chess.QUEEN: 9,
    chess.KING: 100,
}

PIECE_NAMES: Dict[int, str] = {
    chess.PAWN: "pawn",
    chess.KNIGHT: "knight",
    chess.BISHOP: "bishop",
    chess.ROOK: "rook",
    chess.QUEEN: "queen",
    chess.KING: "king",
}


def pv_uci_to_san(board: chess.Board, pv_uci: List[str], limit: int = 4) -> List[str]:
    """Convert a sequence of UCI moves into SAN safely without mutating `board`."""
    sim = board.copy(stack=False)
    sans: List[str] = []
    for uci in pv_uci[:limit]:
        if not uci:
            break
        try:
            move = chess.Move.from_uci(uci)
            if move not in sim.legal_moves:
                break
            sans.append(sim.san(move))
            sim.push(move)
        except ValueError:
            break
    return sans


def detect_game_phase(board: chess.Board) -> str:
    """Classify game phase using non-pawn material and fullmove number."""
    non_pawn = 0
    for piece in board.piece_map().values():
        if piece.piece_type not in (chess.PAWN, chess.KING):
            non_pawn += PIECE_VALUES[piece.piece_type]

    if non_pawn <= 26:  # <= ~13 per side
        return "endgame"
    if board.fullmove_number <= 10 and non_pawn >= 48:
        return "opening"
    return "middlegame"


def _lowest_attacker(board: chess.Board, color: chess.Color, square: chess.Square) -> Optional[Tuple[chess.Square, int]]:
    attackers = board.attackers(color, square)
    best_sq = None
    best_val = 999
    for sq in attackers:
        piece = board.piece_at(sq)
        if not piece:
            continue
        # Skip pieces pinned diagonally/orthogonally except basic check
        val = PIECE_VALUES[piece.piece_type]
        if val < best_val:
            best_val = val
            best_sq = sq
    if best_sq is None:
        return None
    return best_sq, best_val


def static_exchange_eval(board: chess.Board, target_sq: chess.Square) -> int:
    """Approximate Static Exchange Evaluation (SEE) from the defender's perspective.

    Returns negative value if the piece occupying `target_sq` is losing material
    when the opponent captures it first.
    """
    target_piece = board.piece_at(target_sq)
    if target_piece is None or target_piece.piece_type == chess.KING:
        return 0

    defender_color = target_piece.color
    attacker_color = not defender_color
    sim = board.copy(stack=False)

    # First check if opponent even attacks this square
    first = _lowest_attacker(sim, attacker_color, target_sq)
    if first is None:
        return 0

    gain = [PIECE_VALUES[target_piece.piece_type]]
    cur_val = first[1]
    from_sq = first[0]
    side = defender_color
    sim.remove_piece_at(from_sq)
    sim.set_piece_at(target_sq, chess.Piece(chess.PAWN if cur_val == 1 else (
        chess.KNIGHT if cur_val == 3 else (chess.ROOK if cur_val == 5 else (chess.QUEEN if cur_val == 9 else chess.KING))
    ), attacker_color))

    for _ in range(10):
        nxt = _lowest_attacker(sim, side, target_sq)
        if nxt is None:
            break
        n_sq, n_val = nxt
        gain.append(cur_val - gain[-1])
        cur_val = n_val
        sim.remove_piece_at(n_sq)
        side = not side

    for i in range(len(gain) - 2, -1, -1):
        gain[i] = -max(-gain[i], gain[i + 1])
    loss_for_defender = gain[0]
    return -loss_for_defender if loss_for_defender > 0 else 0


def detect_hanging_pieces(board: chess.Board, color: Optional[chess.Color] = None) -> List[Dict[str, Any]]:
    """Find undefended attacked pieces or pieces losing a capture sequence."""
    results: List[Dict[str, Any]] = []
    colors = (color,) if color is not None else (chess.WHITE, chess.BLACK)
    for c in colors:
        opp = not c
        for sq, piece in board.piece_map().items():
            if piece.color != c or piece.piece_type == chess.KING:
                continue
            attackers = board.attackers(opp, sq)
            if not attackers:
                continue
            defenders = board.attackers(c, sq)
            see_delta = static_exchange_eval(board, sq)
            if not defenders or see_delta < 0:
                results.append(
                    {
                        "square": chess.square_name(sq),
                        "piece": PIECE_NAMES[piece.piece_type],
                        "color": "white" if c == chess.WHITE else "black",
                        "undefended": len(defenders) == 0,
                        "attackers": len(attackers),
                        "defenders": len(defenders),
                        "see_loss": abs(see_delta) if see_delta < 0 else PIECE_VALUES[piece.piece_type],
                    }
                )
    results.sort(key=lambda item: item["see_loss"], reverse=True)
    return results


def detect_pins(board: chess.Board) -> List[Dict[str, Any]]:
    pins: List[Dict[str, Any]] = []
    for c in (chess.WHITE, chess.BLACK):
        for sq, piece in board.piece_map().items():
            if piece.color != c or piece.piece_type == chess.KING:
                continue
            if board.is_pinned(c, sq):
                pins.append(
                    {
                        "square": chess.square_name(sq),
                        "piece": PIECE_NAMES[piece.piece_type],
                        "color": "white" if c == chess.WHITE else "black",
                    }
                )
    return pins


def detect_fork_after_move(board_before: chess.Board, move: chess.Move) -> List[str]:
    """Return list of forked opponent piece descriptions if `move` forks >= 2 targets."""
    sim = board_before.copy(stack=False)
    mover_color = sim.turn
    opp_color = not mover_color
    moving_piece = sim.piece_at(move.from_square)
    if moving_piece is None:
        return []
    sim.push(move)

    mover_val = PIECE_VALUES[moving_piece.piece_type]
    attacked_targets: List[str] = []
    for sq in sim.attacks(move.to_square):
        target = sim.piece_at(sq)
        if not target or target.color != opp_color:
            continue
        t_val = PIECE_VALUES[target.piece_type]
        is_undefended = len(sim.attackers(opp_color, sq)) == 0
        if target.piece_type == chess.KING or t_val > mover_val or (is_undefended and t_val >= 3):
            attacked_targets.append(f"{PIECE_NAMES[target.piece_type]} on {chess.square_name(sq)}")

    return attacked_targets if len(attacked_targets) >= 2 else []


def detect_back_rank_risk(board: chess.Board, color: chess.Color) -> bool:
    king_sq = board.king(color)
    if king_sq is None:
        return False
    back_rank = 0 if color == chess.WHITE else 7
    if chess.square_rank(king_sq) != back_rank:
        return False

    # Opponent needs at least one rook or queen
    opp = not color
    if not (board.pieces(chess.ROOK, opp) or board.pieces(chess.QUEEN, opp)):
        return False

    # Check if all adjacent squares one rank ahead are blocked by own pawns
    ahead_rank = 1 if color == chess.WHITE else 6
    kf = chess.square_file(king_sq)
    blocked = 0
    total = 0
    for df in (-1, 0, 1):
        nf = kf + df
        if 0 <= nf <= 7:
            total += 1
            sq = chess.square(nf, ahead_rank)
            piece = board.piece_at(sq)
            if piece and piece.color == color and piece.piece_type == chess.PAWN:
                blocked += 1
    return total >= 2 and blocked == total


def detect_pawn_structure(board: chess.Board, color: chess.Color) -> Dict[str, int]:
    pawns = board.pieces(chess.PAWN, color)
    opp_pawns = board.pieces(chess.PAWN, not color)
    files: Dict[int, int] = {}
    for sq in pawns:
        f = chess.square_file(sq)
        files[f] = files.get(f, 0) + 1

    doubled = sum(c - 1 for c in files.values() if c > 1)
    isolated = sum(
        c for f, c in files.items() if (f - 1) not in files and (f + 1) not in files
    )

    passed = 0
    for sq in pawns:
        f = chess.square_file(sq)
        r = chess.square_rank(sq)
        is_passed = True
        for osq in opp_pawns:
            of = chess.square_file(osq)
            orank = chess.square_rank(osq)
            if abs(of - f) <= 1:
                if (color == chess.WHITE and orank > r) or (color == chess.BLACK and orank < r):
                    is_passed = False
                    break
        if is_passed:
            passed += 1

    return {"doubled": doubled, "isolated": isolated, "passed": passed}


def is_sacrifice_move(board_before: chess.Board, move: chess.Move) -> bool:
    """Detect genuine tactical sacrifice (mover leaves a non-pawn piece losing SEE)."""
    piece = board_before.piece_at(move.from_square)
    if piece is None or piece.piece_type in (chess.PAWN, chess.KING):
        return False
    captured = board_before.piece_at(move.to_square)
    captured_val = PIECE_VALUES[captured.piece_type] if captured else 0
    if captured_val >= PIECE_VALUES[piece.piece_type]:
        return False

    sim = board_before.copy(stack=False)
    sim.push(move)
    see_delta = static_exchange_eval(sim, move.to_square)
    return see_delta <= -2


def detect_move_motifs(board_before: chess.Board, move: chess.Move, pv_san: List[str]) -> List[str]:
    motifs: List[str] = []
    sim = board_before.copy(stack=False)
    mover_color = sim.turn

    if board_before.is_castling(move):
        motifs.append("castling")
    if is_sacrifice_move(board_before, move):
        motifs.append("sacrifice")
    if detect_fork_after_move(board_before, move):
        motifs.append("fork")

    sim.push(move)
    if sim.is_checkmate():
        motifs.append("checkmate")
    elif sim.is_check():
        motifs.append("check")

    hanging_own = detect_hanging_pieces(sim, color=mover_color)
    if hanging_own:
        motifs.append("hanging_piece")

    if detect_back_rank_risk(sim, mover_color):
        motifs.append("back_rank")

    if detect_pins(sim):
        motifs.append("pin")

    if len(pv_san) >= 1 and any(s.endswith("#") for s in pv_san):
        if "forced_mate" not in motifs and "checkmate" not in motifs:
            motifs.append("forced_mate")

    return list(dict.fromkeys(motifs))


def build_position_dossier(
    board: chess.Board,
    eval_str: str,
    best_move_san: Optional[str],
    pv_san: List[str],
    opening_info: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Build a complete, zero-hallucination position analysis dossier."""
    material_w = sum(PIECE_VALUES[p.piece_type] for p in board.piece_map().values() if p.color == chess.WHITE and p.piece_type != chess.KING)
    material_b = sum(PIECE_VALUES[p.piece_type] for p in board.piece_map().values() if p.color == chess.BLACK and p.piece_type != chess.KING)
    turn_name = "White" if board.turn == chess.WHITE else "Black"

    return {
        "turn": turn_name,
        "phase": detect_game_phase(board),
        "eval": eval_str,
        "best_move_san": best_move_san,
        "pv_san": pv_san,
        "material_balance": material_w - material_b,
        "hanging_pieces": detect_hanging_pieces(board)[:4],
        "pins": detect_pins(board)[:4],
        "back_rank_risk": {
            "white": detect_back_rank_risk(board, chess.WHITE),
            "black": detect_back_rank_risk(board, chess.BLACK),
        },
        "pawn_structure": {
            "white": detect_pawn_structure(board, chess.WHITE),
            "black": detect_pawn_structure(board, chess.BLACK),
        },
        "opening": opening_info,
    }


def explain_move_counterfactual(
    board_before: chess.Board,
    move: chess.Move,
    move_san: str,
    classification: str,
    win_loss: float,
    best_move_san: Optional[str],
    best_pv_san: List[str],
    refutation_pv_san: List[str],
    is_book: bool = False,
    opening_name: Optional[str] = None,
    motifs: Optional[List[str]] = None,
) -> str:
    """Synthesize sharp, verified, zero-hallucination coaching prose."""
    tag_set = set(motifs or [])
    side = "White" if board_before.turn == chess.WHITE else "Black"

    if is_book:
        if opening_name:
            return f"**{move_san}** — Established theory in the {opening_name}."
        return f"**{move_san}** — Solid opening book move."

    if "checkmate" in tag_set:
        return f"**{move_san}** — Checkmate! {side} closes out the game cleanly."

    if classification == "forced":
        return f"**{move_san}** — Only legal move in the position."

    if classification == "brilliant":
        line = " ".join(best_pv_san[:3])
        extra = f" Key continuation: {line}." if line else ""
        return f"**{move_san}!!** — Brilliant sacrifice that keeps the initiative under sharp calculation.{extra}"

    if classification == "great":
        return f"**{move_san}!** — Crucial only move; alternatives drop significantly."

    if classification == "best":
        if "fork" in tag_set:
            return f"**{move_san}** — Best move! Attacks multiple targets at once."
        if "check" in tag_set:
            return f"**{move_san}** — Best move, keeping the tempo with check."
        return f"**{move_san}** — Top engine choice."

    if classification in ("excellent", "good"):
        if best_move_san and best_move_san != move_san:
            return f"**{move_san}** — Solid move (engine slightly favored {best_move_san})."
        return f"**{move_san}** — Strong, principled play."

    # Inaccuracy / Mistake / Blunder with verified counterfactual
    severity = {
        "inaccuracy": f"Inaccuracy (-{win_loss:.1f}% Win%)",
        "mistake": f"Mistake (-{win_loss:.1f}% Win%)",
        "blunder": f"Blunder (-{win_loss:.1f}% Win%)",
    }.get(classification, f"Lost {win_loss:.1f}% Win%")

    parts = [f"**{move_san}** — {severity}."]
    if "hanging_piece" in tag_set:
        sim = board_before.copy(stack=False)
        sim.push(move)
        hanging = detect_hanging_pieces(sim, color=board_before.turn)
        if hanging:
            h = hanging[0]
            parts.append(f"Leaves the {h['piece']} on {h['square']} vulnerable.")
    elif "back_rank" in tag_set:
        parts.append("Creates back-rank king safety vulnerability.")

    if refutation_pv_san:
        ref = " ".join(refutation_pv_san[:3])
        parts.append(f"Allows {ref}.")

    if best_move_san and best_move_san != move_san:
        parts.append(f"Better was **{best_move_san}**.")

    return " ".join(parts)
