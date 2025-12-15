import chess
import chess.engine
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
        import chess.pgn
        import io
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
