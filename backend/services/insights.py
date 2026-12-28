"""Cross-game Weakness Genome, Tilt Cascade, Time-Trouble Telemetry, and Repertoire Leak Map."""
from __future__ import annotations

from collections import Counter, defaultdict
from typing import Any, Dict, List, Optional

from .. import database


def compute_insights(username: Optional[str] = None) -> Dict[str, Any]:
    games = database.list_games(username=username, limit=200)
    reviews = database.list_all_game_reviews(username=username)
    uname = username.strip().lower() if username else None

    wdl = {"wins": 0, "draws": 0, "losses": 0}
    openings_map: Dict[str, Dict[str, Any]] = {}
    draw_codes = {"agreed", "repetition", "stalemate", "insufficient", "timevsinsufficient", "50move"}

    for g in games:
        w_name = g["white_username"].lower()
        b_name = g["black_username"].lower()
        eco = g.get("eco") or "A00"
        op_name = g.get("opening_name") or "Unknown Opening"

        if uname:
            if w_name == uname:
                color = "white"
                res = g["white_result"]
            elif b_name == uname:
                color = "black"
                res = g["black_result"]
            else:
                continue
        else:
            color = "white"
            res = g["white_result"]

        if res == "win":
            wdl["wins"] += 1
            outcome = "wins"
        elif res in draw_codes:
            wdl["draws"] += 1
            outcome = "draws"
        else:
            wdl["losses"] += 1
            outcome = "losses"

        key = f"{eco}|{op_name}|{color}"
        entry = openings_map.setdefault(
            key,
            {
                "eco": eco,
                "name": op_name,
                "color": color,
                "games": 0,
                "wins": 0,
                "draws": 0,
                "losses": 0,
                "book_exits": [],
            },
        )
        entry["games"] += 1
        entry[outcome] += 1

    # Aggregate deep telemetry from analyzed game reviews
    phase_buckets: Dict[str, List[float]] = {"opening": [], "middlegame": [], "endgame": []}
    motif_counts: Counter = Counter()
    accuracies: List[float] = []
    rating_trend: List[Dict[str, Any]] = []
    time_safe_accs: List[float] = []
    time_trouble_accs: List[float] = []
    total_mistakes = 0
    cascade_mistakes = 0

    for item in reviews:
        w_name = item["white_username"].lower()
        b_name = item["black_username"].lower()
        review = item["review"]
        moves = review.get("moves", [])
        summary = review.get("summary", {})

        if uname and uname not in (w_name, b_name):
            continue
        is_white = (w_name == uname) if uname else True
        side_key = "white" if is_white else "black"

        eco = summary.get("eco") or item.get("eco") or "A00"
        op_name = summary.get("opening_name") or item.get("opening_name") or "Unknown Opening"
        op_key = f"{eco}|{op_name}|{side_key}"
        if op_key in openings_map and summary.get("book_end_index", -1) >= 0:
            openings_map[op_key]["book_exits"].append(summary["book_end_index"] + 1)

        acc_val = summary.get("white_accuracy" if is_white else "black_accuracy")
        rat_val = summary.get("white_rating" if is_white else "black_rating")
        if acc_val is not None:
            accuracies.append(float(acc_val))
            rating_trend.append(
                {
                    "game_id": item["id"],
                    "date": item["date_played"],
                    "accuracy": acc_val,
                    "rating": rat_val,
                }
            )

        for ph in ("opening", "middlegame", "endgame"):
            v = summary.get("phase_accuracy", {}).get(ph, {}).get(side_key)
            if v is not None:
                phase_buckets[ph].append(float(v))

        last_mistake_ply: Optional[int] = None
        for m in moves:
            if m.get("is_white") != is_white or m.get("is_book"):
                continue
            cls = m.get("classification")
            if cls in ("mistake", "blunder"):
                total_mistakes += 1
                if last_mistake_ply is not None and (m["move_index"] - last_mistake_ply) <= 4:
                    cascade_mistakes += 1
                last_mistake_ply = m["move_index"]
                motifs = m.get("motifs") or ["tactics"]
                for tag in motifs:
                    if tag not in ("castling", "checkmate"):
                        motif_counts[tag] += 1

            clk = m.get("clock_seconds")
            if clk is not None:
                if clk < 60.0:
                    time_trouble_accs.append(float(m.get("accuracy", 0.0)))
                else:
                    time_safe_accs.append(float(m.get("accuracy", 0.0)))

    phase_avg = {
        ph: round(sum(vals) / len(vals), 1) if vals else None
        for ph, vals in phase_buckets.items()
    }

    repertoire = []
    for entry in openings_map.values():
        exits = entry.pop("book_exits")
        entry["avg_book_exit_move"] = round(sum(exits) / len(exits) / 2.0, 1) if exits else None
        repertoire.append(entry)
    repertoire.sort(key=lambda r: r["games"], reverse=True)

    tilt_pct = round((cascade_mistakes / total_mistakes) * 100.0, 1) if total_mistakes > 0 else 0.0
    safe_acc = round(sum(time_safe_accs) / len(time_safe_accs), 1) if time_safe_accs else None
    trouble_acc = round(sum(time_trouble_accs) / len(time_trouble_accs), 1) if time_trouble_accs else None

    recommendations: List[str] = []
    if motif_counts:
        top_motif, top_cnt = motif_counts.most_common(1)[0]
        recommendations.append(
            f"Top blindspot: '{top_motif.replace('_', ' ')}' appeared in {top_cnt} mistake/blunder moments."
        )
    if tilt_pct >= 30.0:
        recommendations.append(
            f"{tilt_pct:.0f}% of your mistakes cluster within 2 moves of an earlier error — pause 10s after any setback."
        )
    if safe_acc is not None and trouble_acc is not None and (safe_acc - trouble_acc) >= 10.0:
        recommendations.append(
            f"Time trouble drops your accuracy from {safe_acc:.1f}% to {trouble_acc:.1f}% (<60s). Practice faster opening recall."
        )
    if not recommendations and games:
        recommendations.append("Analyze more games in Game Review to unlock your full Weakness Genome & Personal Puzzles.")

    due_puzzles = database.list_puzzles(due_only=True, limit=100)
    all_puzzles = database.list_puzzles(due_only=False, limit=100)

    return {
        "username": username or "All Games",
        "total_games": len(games),
        "analyzed_games": len(rating_trend),
        "wdl": wdl,
        "avg_accuracy": round(sum(accuracies) / len(accuracies), 1) if accuracies else None,
        "phase_accuracy": phase_avg,
        "blindspots": [{"motif": k, "count": v} for k, v in motif_counts.most_common(8)],
        "tilt_cascade_pct": tilt_pct,
        "total_mistakes": total_mistakes,
        "cascade_mistakes": cascade_mistakes,
        "time_telemetry": {
            "normal_accuracy": safe_acc,
            "time_trouble_accuracy": trouble_acc,
            "normal_moves": len(time_safe_accs),
            "time_trouble_moves": len(time_trouble_accs),
        },
        "repertoire": repertoire[:15],
        "rating_trend": list(reversed(rating_trend[-20:])),
        "puzzles_due": len(due_puzzles),
        "puzzles_total": len(all_puzzles),
        "recommendations": recommendations,
    }
