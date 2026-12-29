"""Scientifically grounded chess evaluation, accuracy, classification, and rating math.

References:
- Expected Win% sigmoid and move/game accuracy equations follow Lichess's published model
  (lila/modules/analyse/src/main/WinPercent.scala & AccuracyPercent.scala).
- Performance rating uses a smooth, continuous, monotonic curve anchored to empirical
  accuracy/ACPL distributions with Empirical-Bayes shrinkage and sample-size confidence intervals.
"""
from __future__ import annotations

import math
from typing import Dict, List, Optional, Sequence, Tuple

CLASSIFICATION_SYMBOLS: Dict[str, str] = {
    "book": "📖",
    "forced": "→",
    "brilliant": "!!",
    "great": "!",
    "best": "★",
    "excellent": "✓",
    "good": "✓",
    "inaccuracy": "?!",
    "mistake": "?",
    "blunder": "??",
}

WIN_PERCENT_K = 0.00368208
ACC_SCALE = 103.1668
ACC_DECAY = -0.04354
ACC_OFFSET = -3.1669


def clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, value))


def score_to_win_percent(
    eval_cp: Optional[int],
    mate_in: Optional[int] = None,
    for_white: bool = True,
) -> float:
    """Convert White-perspective centipawn or mate score into expected Win% [0, 100].

    NOTE: Terminal checkmates must be resolved by the caller using board.is_checkmate(),
    never by passing mate_in == 0 ambiguously.
    """
    if mate_in is not None:
        if mate_in > 0:
            white_win = 100.0
        elif mate_in < 0:
            white_win = 0.0
        else:
            white_win = 50.0
        return white_win if for_white else 100.0 - white_win

    cp = 0 if eval_cp is None else int(eval_cp)
    # Guard math.exp overflow for extreme centipawn values
    cp_clamped = clamp(float(cp), -5000.0, 5000.0)
    white_win = 100.0 / (1.0 + math.exp(-WIN_PERCENT_K * cp_clamped))
    return clamp(white_win if for_white else 100.0 - white_win, 0.0, 100.0)


def move_accuracy(win_before: float, win_after: float) -> float:
    """Compute per-move accuracy [0, 100] from player-perspective Win% before/after."""
    win_loss = max(0.0, float(win_before) - float(win_after))
    raw = ACC_SCALE * math.exp(ACC_DECAY * win_loss) + ACC_OFFSET
    return round(clamp(raw, 0.0, 100.0), 2)


def _stddev(values: Sequence[float]) -> float:
    n = len(values)
    if n < 2:
        return 0.0
    mean = sum(values) / n
    var = sum((v - mean) ** 2 for v in values) / n
    return math.sqrt(var)


def game_accuracy(
    win_percents_before: Sequence[float],
    move_accuracies: Sequence[float],
) -> float:
    """Compute Lichess-style volatility-weighted mean + harmonic mean game accuracy.

    `win_percents_before` contains the mover's expected Win% before each analyzed move.
    """
    n = len(move_accuracies)
    if n == 0:
        return 0.0
    if n == 1:
        return round(clamp(float(move_accuracies[0]), 0.0, 100.0), 1)

    window_size = int(clamp(n // 10, 2, 8))
    weights: List[float] = []
    for i in range(n):
        start = max(0, i - window_size // 2)
        end = min(len(win_percents_before), start + window_size)
        window = win_percents_before[start:end]
        vol = _stddev(window) if len(window) >= 2 else 0.5
        weights.append(clamp(vol, 0.5, 12.0))

    weight_sum = sum(weights)
    weighted_mean = (
        sum(w * a for w, a in zip(weights, move_accuracies)) / weight_sum
        if weight_sum > 0
        else sum(move_accuracies) / n
    )

    # Smooth harmonic mean (floor accuracy at 1.0 to avoid single-blunder divide-by-zero)
    inv_sum = sum(1.0 / max(1.0, float(a)) for a in move_accuracies)
    harmonic_mean = n / inv_sum if inv_sum > 0 else weighted_mean

    combined = (weighted_mean + harmonic_mean) / 2.0
    return round(clamp(combined, 0.0, 100.0), 1)


def classify_move(
    win_before: float,
    win_after: float,
    is_best_move: bool = False,
    multipv_gap: float = 0.0,
    is_sacrifice: bool = False,
    is_book: bool = False,
    is_forced: bool = False,
    allowed_forced_mate: bool = False,
) -> Tuple[str, str]:
    """Classify a move scientifically using Win% loss, MultiPV gap, and sacrifice status.

    Returns (classification_key, display_symbol).
    """
    if is_book:
        return "book", CLASSIFICATION_SYMBOLS["book"]
    if is_forced:
        return "forced", CLASSIFICATION_SYMBOLS["forced"]

    win_loss = max(0.0, float(win_before) - float(win_after))

    if allowed_forced_mate and win_before >= 15.0:
        return "blunder", CLASSIFICATION_SYMBOLS["blunder"]

    if is_sacrifice and win_loss <= 2.5 and win_before < 85.0 and win_after >= 45.0 and multipv_gap >= 8.0:
        return "brilliant", CLASSIFICATION_SYMBOLS["brilliant"]

    if (
        win_loss <= 2.0
        and 15.0 <= win_before <= 85.0
        and multipv_gap >= 15.0
    ):
        return "great", CLASSIFICATION_SYMBOLS["great"]

    if is_best_move or win_loss <= 0.5:
        return "best", CLASSIFICATION_SYMBOLS["best"]
    if win_loss <= 2.0:
        return "excellent", CLASSIFICATION_SYMBOLS["excellent"]
    if win_loss <= 5.0:
        return "good", CLASSIFICATION_SYMBOLS["good"]
    if win_loss <= 10.0:
        return "inaccuracy", CLASSIFICATION_SYMBOLS["inaccuracy"]
    if win_loss <= 20.0:
        return "mistake", CLASSIFICATION_SYMBOLS["mistake"]
    return "blunder", CLASSIFICATION_SYMBOLS["blunder"]


def _accuracy_to_raw_elo(acc: float) -> float:
    """Smooth piecewise-linear + sigmoid-anchored monotonic mapping from Accuracy% to Elo.

    Anchors (non-book accuracy across club-to-GM play):
      40% -> 450, 58% -> 850, 72% -> 1350, 82% -> 1800, 90% -> 2200, 96% -> 2600, 100% -> 2880.
    """
    anchors = (
        (0.0, 400.0),
        (40.0, 450.0),
        (58.0, 850.0),
        (72.0, 1350.0),
        (82.0, 1800.0),
        (90.0, 2200.0),
        (96.0, 2600.0),
        (100.0, 2880.0),
    )
    a = clamp(float(acc), 0.0, 100.0)
    for (x0, y0), (x1, y1) in zip(anchors[:-1], anchors[1:]):
        if a <= x1:
            t = (a - x0) / (x1 - x0) if x1 > x0 else 0.0
            # Smooth Hermite interpolation for C1 continuity
            smooth_t = t * t * (3.0 - 2.0 * t)
            return y0 + (y1 - y0) * smooth_t
    return anchors[-1][1]


def estimate_performance_rating(
    non_book_accuracies: Sequence[float],
    non_book_cpls: Sequence[int],
    opponent_elo: Optional[int] = None,
    win_percents_before: Optional[Sequence[float]] = None,
) -> Dict[str, int | bool]:
    """Estimate calibrated single-game performance Elo with Empirical-Bayes shrinkage & CI.

    Avoids cliff discontinuities, blunder double-counting, and mate-score inflation.
    """
    n_eff = len(non_book_accuracies)
    prior = float(opponent_elo) if opponent_elo and 400 <= opponent_elo <= 3200 else 1200.0

    if n_eff == 0:
        return {
            "rating": int(round(prior / 25.0) * 25),
            "ci": 450,
            "sample_moves": 0,
            "reliable": False,
        }

    if win_percents_before and len(win_percents_before) == n_eff:
        acc_est = game_accuracy(win_percents_before, non_book_accuracies)
    else:
        acc_est = sum(non_book_accuracies) / n_eff

    # Cap per-move CPL at 1000 to prevent mate scores from dominating ACPL
    capped_cpls = [clamp(float(max(0, c)), 0.0, 1000.0) for c in non_book_cpls]
    acpl = sum(capped_cpls) / len(capped_cpls) if capped_cpls else 60.0
    acpl_elo = clamp(2950.0 * math.exp(-0.0112 * acpl), 400.0, 2900.0)
    acc_elo = _accuracy_to_raw_elo(acc_est)

    # Blend 70% accuracy-based (win-rate invariant) + 30% capped-ACPL-based
    raw_elo = 0.70 * acc_elo + 0.30 * acpl_elo

    # Empirical-Bayes shrinkage toward prior (weight grows smoothly with sample size)
    shrink_k = 8.0
    weight = n_eff / (n_eff + shrink_k)
    shrunk = weight * raw_elo + (1.0 - weight) * prior
    rating = int(round(clamp(shrunk, 400.0, 2900.0) / 10.0) * 10)
    ci = int(round(clamp(380.0 / math.sqrt(max(1, n_eff)), 60.0, 450.0)))

    return {
        "rating": rating,
        "ci": ci,
        "sample_moves": n_eff,
        "reliable": n_eff >= 8,
    }
