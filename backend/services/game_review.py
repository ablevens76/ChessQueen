import chess
import chess.engine
import chess.pgn
import io
from typing import List, Dict, Optional

STOCKFISH_PATH = "/usr/games/stockfish"

# Move classification thresholds (centipawns lost)
THRESHOLDS = {
    "brilliant": -50,   # Gained 50+ cp unexpectedly
    "great": -20,       # Gained 20+ cp
    "good": 0,          # Best or equal move
    "inaccuracy": 50,   # Lost 50+ cp
    "mistake": 100,     # Lost 100+ cp  
    "blunder": 200,     # Lost 200+ cp
}

CLASSIFICATION_EMOJI = {
    "brilliant": "💡",
    "great": "✨",
    "good": "✓",
    "inaccuracy": "?!",
    "mistake": "?",
    "blunder": "??",
}


def classify_move(cp_loss: int) -> str:
    """Classify a move based on centipawn loss."""
    if cp_loss <= THRESHOLDS["brilliant"]:
        return "brilliant"
    elif cp_loss <= THRESHOLDS["great"]:
        return "great"
    elif cp_loss <= THRESHOLDS["good"]:
        return "good"
    elif cp_loss <= THRESHOLDS["inaccuracy"]:
        return "inaccuracy"
    elif cp_loss <= THRESHOLDS["mistake"]:
        return "mistake"
    else:
        return "blunder"


def get_eval_cp(info) -> int:
    """Extract centipawn score from engine info."""
    score = info.get("score")
    if score is None:
        return 0
    
    white_score = score.white()
    if white_score.is_mate():
        mate_in = white_score.mate()
        return 10000 if mate_in > 0 else -10000
    return white_score.score() or 0


def analyze_full_game(pgn_text: str, depth: int = 12) -> List[Dict]:
    """
    Analyze every move in a game.
    Returns list of analysis for each move.
    """
    engine = chess.engine.SimpleEngine.popen_uci(STOCKFISH_PATH)
    
    try:
        board = chess.Board()
        
        # Parse PGN to get moves
        game = chess.pgn.read_game(io.StringIO(pgn_text))
        if not game:
            return []
        
        moves = list(game.mainline_moves())
        results = []
        prev_eval = 0
        
        for i, move in enumerate(moves):
            is_white = board.turn == chess.WHITE
            
            # Analyze position BEFORE the move
            info_before = engine.analyse(board, chess.engine.Limit(depth=depth))
            eval_before = get_eval_cp(info_before)
            best_move_before = info_before.get("pv", [None])[0]
            
            # Make the move
            san = board.san(move)
            board.push(move)
            
            # Analyze position AFTER the move
            info_after = engine.analyse(board, chess.engine.Limit(depth=depth))
            eval_after = get_eval_cp(info_after)
            
            # Calculate centipawn loss (from the player's perspective)
            if is_white:
                cp_loss = eval_before - eval_after
            else:
                cp_loss = eval_after - eval_before
            
            # Classify the move
            classification = classify_move(cp_loss)
            
            # Get best move if different
            best_move_san = None
            if best_move_before and best_move_before != move:
                # Temporarily go back to analyze best move
                board.pop()
                best_move_san = board.san(best_move_before)
                board.push(move)
            
            results.append({
                "move_index": i,
                "move": san,
                "is_white": is_white,
                "eval_before": eval_before,
                "eval_after": eval_after,
                "cp_loss": cp_loss,
                "classification": classification,
                "emoji": CLASSIFICATION_EMOJI[classification],
                "best_move": best_move_san,
                "fen_after": board.fen()
            })
            
            prev_eval = eval_after
        
        return results
    
    finally:
        engine.quit()


def generate_move_commentary(move_analysis: Dict) -> str:
    """Generate natural language commentary for a move."""
    move = move_analysis["move"]
    classification = move_analysis["classification"]
    emoji = move_analysis["emoji"]
    best_move = move_analysis["best_move"]
    cp_loss = move_analysis["cp_loss"]
    is_white = move_analysis["is_white"]
    player = "White" if is_white else "Black"
    
    if classification == "brilliant":
        return f"**{move}** is brilliant! {player} finds a move the engine didn't expect."
    
    elif classification == "great":
        return f"**{move}** - strong play here."
    
    elif classification == "good":
        if best_move and best_move != move:
            return f"**{move}** is fine. {best_move} was the engine's top choice."
        return f"**{move}** - this is the best move."
    
    elif classification == "inaccuracy":
        return f"**{move}** - slight inaccuracy. Better was {best_move}."
    
    elif classification == "mistake":
        return f"**{move}** is a mistake! {best_move} keeps the advantage."
    
    elif classification == "blunder":
        return f"**{move}** - blunder! Should have played {best_move}."
    
    return f"{move}"


def estimate_player_rating(analysis: List[Dict], is_white: bool) -> int:
    """
    Estimate a player's rating based on their move quality.
    Uses average centipawn loss as the primary metric.
    
    Rating estimation formula based on chess.com's methodology:
    - Master level (2200+): avg CPL < 20
    - Expert (1800-2200): avg CPL 20-40
    - Intermediate (1400-1800): avg CPL 40-80
    - Beginner (800-1400): avg CPL 80-150
    - Novice (<800): avg CPL > 150
    """
    player_moves = [m for m in analysis if m["is_white"] == is_white]
    
    if not player_moves:
        return 1000
    
    # Calculate average centipawn loss
    total_cp_loss = sum(max(0, m["cp_loss"]) for m in player_moves)
    avg_cp_loss = total_cp_loss / len(player_moves)
    
    # Count blunders and mistakes
    blunders = sum(1 for m in player_moves if m["classification"] == "blunder")
    mistakes = sum(1 for m in player_moves if m["classification"] == "mistake")
    inaccuracies = sum(1 for m in player_moves if m["classification"] == "inaccuracy")
    
    # Base rating from average CPL
    if avg_cp_loss < 15:
        base_rating = 2400
    elif avg_cp_loss < 25:
        base_rating = 2100
    elif avg_cp_loss < 40:
        base_rating = 1900
    elif avg_cp_loss < 60:
        base_rating = 1600
    elif avg_cp_loss < 80:
        base_rating = 1400
    elif avg_cp_loss < 100:
        base_rating = 1200
    elif avg_cp_loss < 130:
        base_rating = 1000
    else:
        base_rating = 800
    
    # Penalty for blunders/mistakes (normalized by game length)
    moves_count = len(player_moves)
    blunder_rate = blunders / moves_count * 100
    mistake_rate = mistakes / moves_count * 100
    
    penalty = int(blunder_rate * 15 + mistake_rate * 5)
    
    estimated = max(400, min(2800, base_rating - penalty))
    
    # Round to nearest 50
    return round(estimated / 50) * 50
    

def generate_game_summary(analysis: List[Dict], white_name: str, black_name: str) -> Dict:
    """
    Generate a summary of the game including ratings and Queen's commentary.
    """
    import requests
    
    # Count move classifications for each player
    white_stats = {"brilliant": 0, "great": 0, "good": 0, "inaccuracy": 0, "mistake": 0, "blunder": 0}
    black_stats = {"brilliant": 0, "great": 0, "good": 0, "inaccuracy": 0, "mistake": 0, "blunder": 0}
    
    white_cp_loss = []
    black_cp_loss = []
    
    for m in analysis:
        if m["is_white"]:
            white_stats[m["classification"]] += 1
            white_cp_loss.append(max(0, m["cp_loss"]))
        else:
            black_stats[m["classification"]] += 1
            black_cp_loss.append(max(0, m["cp_loss"]))
    
    # Calculate ratings
    white_rating = estimate_player_rating(analysis, is_white=True)
    black_rating = estimate_player_rating(analysis, is_white=False)
    
    # Calculate averages
    white_avg_cpl = sum(white_cp_loss) / len(white_cp_loss) if white_cp_loss else 0
    black_avg_cpl = sum(black_cp_loss) / len(black_cp_loss) if black_cp_loss else 0
    
    # Generate Queen's summary using Qwen
    summary_prompt = f"""Briefly summarize this chess game in 2-3 sentences. Be casual and insightful.

Stats:
- {white_name} (White): {white_stats['blunder']} blunders, {white_stats['mistake']} mistakes, {white_stats['inaccuracy']} inaccuracies. Avg CPL: {white_avg_cpl:.0f}
- {black_name} (Black): {black_stats['blunder']} blunders, {black_stats['mistake']} mistakes, {black_stats['inaccuracy']} inaccuracies. Avg CPL: {black_avg_cpl:.0f}

Estimated performance ratings: {white_name} ~{white_rating}, {black_name} ~{black_rating}

Give a brief summary of who played better, any notable patterns, and what decided the game."""

    try:
        response = requests.post(
            "http://localhost:11434/api/generate",
            json={
                "model": "qwen2.5:14b",
                "prompt": summary_prompt,
                "system": "You are The Queen, a casual chess coach. Give a brief, insightful game summary. Be direct and helpful.",
                "stream": False,
                "options": {"temperature": 0.7, "num_ctx": 2048}
            },
            timeout=30
        )
        response.raise_for_status()
        queen_summary = response.json().get("response", "Game analyzed successfully.")
    except Exception as e:
        queen_summary = f"White played at ~{white_rating} level with {white_stats['blunder']} blunders. Black played at ~{black_rating} level with {black_stats['blunder']} blunders."
    
    return {
        "white_rating": white_rating,
        "black_rating": black_rating,
        "white_stats": white_stats,
        "black_stats": black_stats,
        "white_avg_cpl": round(white_avg_cpl, 1),
        "black_avg_cpl": round(black_avg_cpl, 1),
        "queen_summary": queen_summary
    }

