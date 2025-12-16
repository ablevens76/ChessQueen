import os
import re
from typing import List, Dict, Optional, Tuple
from functools import lru_cache
import requests

DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "data")
TSV_FILES = ["a.tsv", "b.tsv", "c.tsv", "d.tsv", "e.tsv"]
OLLAMA_URL = "http://localhost:11434"

# Cache for openings
_openings_list: Optional[List[Dict]] = None
_opening_tree: Optional[Dict] = None


def normalize_moves(pgn_moves: str) -> List[str]:
    """Convert PGN moves to a list of SAN moves without move numbers."""
    cleaned = re.sub(r'\d+\.+\s*', '', pgn_moves)
    return cleaned.split()


def load_all_openings() -> Tuple[List[Dict], Dict]:
    """
    Load all openings and build a tree structure.
    Returns:
        - List of openings: [{"eco": "C50", "name": "Italian Game", "moves": ["e4", "e5", ...]}]
        - Tree: {"e4": {"e5": {"Nf3": {"Nc6": {"Bc4": {"eco": "C50", "name": "Italian"}}}}}}
    """
    global _openings_list, _opening_tree
    
    if _openings_list is not None:
        return _openings_list, _opening_tree
    
    openings = []
    tree = {}
    
    for tsv_file in TSV_FILES:
        path = os.path.join(DATA_DIR, tsv_file)
        if not os.path.exists(path):
            continue
        
        with open(path, 'r', encoding='utf-8') as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith('eco'):
                    continue
                
                parts = line.split('\t')
                if len(parts) >= 3:
                    eco = parts[0]
                    name = parts[1]
                    pgn = parts[2]
                    moves = normalize_moves(pgn)
                    
                    if moves:
                        openings.append({
                            "eco": eco,
                            "name": name,
                            "moves": moves,
                            "pgn": pgn
                        })
                        
                        # Build tree
                        node = tree
                        for i, move in enumerate(moves):
                            if move not in node:
                                node[move] = {}
                            node = node[move]
                        
                        # Mark end of opening line
                        node["_opening"] = {"eco": eco, "name": name}
    
    _openings_list = openings
    _opening_tree = tree
    print(f"Loaded {len(openings)} openings for lessons")
    return openings, tree


def get_all_openings() -> List[Dict]:
    """Get list of all openings for dropdown."""
    openings, _ = load_all_openings()
    return openings


def search_openings(query: str) -> List[Dict]:
    """Search openings by name or ECO code."""
    openings, _ = load_all_openings()
    query = query.lower()
    
    results = []
    for op in openings:
        if query in op["name"].lower() or query in op["eco"].lower():
            results.append(op)
    
    return results[:50]  # Limit results


def get_continuations(moves_played: List[str]) -> List[Dict]:
    """
    Get valid continuations from the current position.
    Returns list of moves with their resulting opening names.
    """
    _, tree = load_all_openings()
    
    # Navigate to current position in tree
    node = tree
    for move in moves_played:
        if move in node:
            node = node[move]
        else:
            return []  # Position not in book
    
    # Get all continuations
    continuations = []
    for move, subtree in node.items():
        if move.startswith("_"):
            continue
        
        # Find what opening this leads to
        opening_name = None
        if "_opening" in subtree:
            opening_name = subtree["_opening"]["name"]
        else:
            # Look deeper for opening name
            def find_opening(n):
                if "_opening" in n:
                    return n["_opening"]["name"]
                for k, v in n.items():
                    if not k.startswith("_") and isinstance(v, dict):
                        result = find_opening(v)
                        if result:
                            return result
                return None
            opening_name = find_opening(subtree)
        
        continuations.append({
            "move": move,
            "opening_name": opening_name or "Continuation"
        })
    
    return continuations


def validate_move(moves_played: List[str], user_move: str) -> Dict:
    """
    Check if user's move is a valid book continuation.
    Returns: {"valid": bool, "continuations": [...], "hint": str}
    """
    continuations = get_continuations(moves_played)
    valid_moves = [c["move"] for c in continuations]
    
    if user_move in valid_moves:
        return {"valid": True, "continuations": continuations}
    else:
        # Generate hint based on what moves are valid
        hint = ""
        if not continuations:
            hint = "You've reached the end of this opening line!"
        else:
            # Give a vague hint
            pieces = set()
            for c in continuations:
                move = c["move"]
                if move[0].isupper():
                    pieces.add(move[0])
                else:
                    pieces.add("Pawn")
            
            if len(pieces) == 1:
                piece = list(pieces)[0]
                piece_names = {"N": "knight", "B": "bishop", "R": "rook", "Q": "queen", "K": "king", "Pawn": "pawn"}
                hint = f"The {piece_names.get(piece, 'piece')} wants to move here."
            else:
                hint = "Think about controlling the center or developing your pieces."
        
        return {"valid": False, "continuations": continuations, "hint": hint}


def generate_lesson_commentary(
    move: str, 
    is_queen_move: bool, 
    opening_name: str,
    move_number: int,
    was_correct: bool = True
) -> str:
    """Generate Queen's commentary for a move using Qwen."""
    
    system_prompt = """You are The Queen - a chess coach teaching openings.

STYLE:
- Natural and conversational, like a friend who's great at chess
- Encouraging but not fake - acknowledge when moves are tricky
- Explain the PURPOSE of each move (control center, develop pieces, prepare castling, etc.)
- Keep it SHORT - 1-2 sentences max
- NO "dear player", "your majesty", or formal stuff

EXAMPLES:
- "e4 - Classic. Grabbing the center right away."
- "Nice! c5 fights for d4 immediately. That's the Sicilian spirit."
- "Nf3 develops and eyes e5. Solid."
- "This is where it gets interesting - you have a few good choices here."
"""

    if is_queen_move:
        prompt = f"You (The Queen) just played {move} in the {opening_name} opening (move {move_number}). Briefly explain why this is a good move in 1-2 sentences. Be natural, not formal."
    elif was_correct:
        prompt = f"The student correctly played {move} in the {opening_name} opening (move {move_number}). Briefly praise them and explain what makes this move good in 1-2 sentences."
    else:
        prompt = f"The student made a wrong move in the {opening_name} opening. Give them an encouraging hint to try again. Don't tell them the answer directly."
    
    payload = {
        "model": "qwen2.5:14b",
        "prompt": prompt,
        "system": system_prompt,
        "stream": False,
        "options": {"temperature": 0.7, "num_ctx": 2048}
    }
    
    try:
        response = requests.post(f"{OLLAMA_URL}/api/generate", json=payload, timeout=30)
        response.raise_for_status()
        return response.json().get("response", "Let's continue.")
    except Exception as e:
        # Fallback commentary
        if is_queen_move:
            return f"{move} - a solid developing move."
        elif was_correct:
            return f"Good! {move} is the right idea."
        else:
            return "Not quite - think about developing your pieces toward the center."


# Pre-load on import
load_all_openings()
