import chess
import chess.engine
import requests
from typing import Optional

STOCKFISH_PATH = "/usr/games/stockfish"
OLLAMA_URL = "http://localhost:11434"

class QueenChatService:
    """
    The Queen - A chess coach that combines Stockfish analysis with Qwen conversational AI.
    """
    
    def __init__(self):
        self.engine = None
        
    def get_engine(self):
        """Lazy load Stockfish engine."""
        if not self.engine:
            try:
                self.engine = chess.engine.SimpleEngine.popen_uci(STOCKFISH_PATH)
            except Exception as e:
                print(f"Failed to load Stockfish: {e}")
                return None
        return self.engine
    
    def analyze_position(self, fen: str, depth: int = 15) -> dict:
        """Get Stockfish analysis for a position."""
        engine = self.get_engine()
        if not engine:
            return {"error": "Stockfish unavailable"}
        
        try:
            board = chess.Board(fen)
            info = engine.analyse(board, chess.engine.Limit(depth=depth))
            
            score = info.get("score")
            pv = info.get("pv", [])
            
            # Format score
            if score.is_mate():
                eval_str = f"Mate in {score.white().mate()}"
                eval_cp = 9999 if score.white().mate() > 0 else -9999
            else:
                cp = score.white().score()
                eval_cp = cp
                eval_str = f"{cp/100:+.2f}"
            
            # Get best line
            best_line = [move.uci() for move in pv[:5]]
            
            return {
                "eval": eval_str,
                "eval_cp": eval_cp,
                "best_move": pv[0].uci() if pv else None,
                "best_line": best_line,
                "depth": info.get("depth", depth)
            }
        except Exception as e:
            return {"error": str(e)}
    
    def query_qwen(self, prompt: str, system_prompt: str) -> str:
        """Query Qwen via Ollama for conversational response."""
        payload = {
            "model": "qwen2.5:14b",
            "prompt": prompt,
            "system": system_prompt,
            "stream": False,
            "options": {
                "temperature": 0.7,
                "num_ctx": 4096
            }
        }
        
        try:
            response = requests.post(f"{OLLAMA_URL}/api/generate", json=payload, timeout=60)
            response.raise_for_status()
            return response.json().get("response", "I'm having trouble connecting right now.")
        except requests.exceptions.RequestException as e:
            return f"Error connecting to Qwen: {e}"
    
    def chat(self, message: str, fen: str, pgn: str, move_number: int, total_moves: int) -> str:
        """
        Process a chat message about the current position.
        Combines Stockfish analysis with Qwen's conversational ability.
        """
        # Get position analysis
        analysis = self.analyze_position(fen)
        
        # Build context for Qwen
        system_prompt = """You are 'The Queen' - a sharp, casual chess coach who gets straight to the point.

STYLE:
- Be casual and encouraging, like a friend who's good at chess
- NO "dear player", "your majesty", or formal pleasantries
- Keep responses short (2-3 sentences max)
- Reference specific squares and pieces when relevant

TACTICS:
- Point out tactical patterns (pins, forks, skewers, discovered attacks)
- Mention potential traps the opponent could set up
- Show concrete variations when helpful (e.g., "If Nf3, then Bg4 pins the knight")
- Explain WHY a move is good or bad, not just that it is

EXAMPLES:
- Bad: "A wise choice, your majesty! This move is excellent."
- Good: "Nice! Nc3 develops with tempo since it attacks the d5 pawn. Watch out for ...Bb4 pinning your knight though."
- Good: "That's a mistake - after Bxf7+ Kxf7, White wins back the piece with Qb3+ forking king and bishop."
"""

        context = f"""Current Position (FEN): {fen}
Move number: {move_number} of {total_moves}
Stockfish evaluation: {analysis.get('eval', 'unavailable')}
Best continuation: {' '.join(analysis.get('best_line', [])[:3]) or 'unavailable'}

Player's question: {message}"""


        response = self.query_qwen(context, system_prompt)
        return response
    
    def close(self):
        if self.engine:
            self.engine.quit()


# Singleton instance
_queen_service: Optional[QueenChatService] = None

def get_queen_service() -> QueenChatService:
    global _queen_service
    if _queen_service is None:
        _queen_service = QueenChatService()
    return _queen_service
