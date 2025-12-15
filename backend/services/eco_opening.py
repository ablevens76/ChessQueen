import os
import re
from typing import Optional, List, Dict, Tuple
from functools import lru_cache

DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "data")
TSV_FILES = ["a.tsv", "b.tsv", "c.tsv", "d.tsv", "e.tsv"]

# Global cache for openings
_openings_cache: Optional[Dict[str, Tuple[str, str, List[str]]]] = None


def normalize_moves(pgn_moves: str) -> List[str]:
    """Convert PGN moves to a list of SAN moves without move numbers."""
    # Remove move numbers like "1." or "15..."
    cleaned = re.sub(r'\d+\.+\s*', '', pgn_moves)
    return cleaned.split()


def load_openings() -> Dict[str, Tuple[str, str, List[str]]]:
    """
    Load all openings from TSV files.
    Returns dict: { "e4 e5 Nf3 Nc6": ("C50", "Italian Game", ["e4", "e5", "Nf3", "Nc6"]) }
    """
    global _openings_cache
    if _openings_cache is not None:
        return _openings_cache
    
    openings = {}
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
                        key = ' '.join(moves)
                        openings[key] = (eco, name, moves)
    
    _openings_cache = openings
    print(f"Loaded {len(openings)} opening lines")
    return openings


def find_opening_for_moves(game_moves: List[str]) -> Tuple[int, Optional[str], Optional[str]]:
    """
    Find the longest matching opening for a sequence of moves.
    
    Args:
        game_moves: List of SAN moves from the game (e.g., ["e4", "e5", "Nf3", "Nc6"])
    
    Returns:
        (book_end_index, eco_code, opening_name)
        - book_end_index: Index of the last move that's still in book (0-based)
                          -1 if even the first move is out of book
        - eco_code: The ECO code of the matched opening
        - opening_name: The name of the matched opening
    """
    openings = load_openings()
    
    best_match_length = 0
    best_eco = None
    best_name = None
    
    # Check all prefixes of the game moves
    for i in range(len(game_moves), 0, -1):
        prefix = ' '.join(game_moves[:i])
        if prefix in openings:
            eco, name, _ = openings[prefix]
            if i > best_match_length:
                best_match_length = i
                best_eco = eco
                best_name = name
                break  # Found the longest match
    
    if best_match_length == 0:
        # Try to find partial matches - the first n moves might still be theory
        for i in range(1, len(game_moves) + 1):
            prefix = ' '.join(game_moves[:i])
            if prefix in openings:
                eco, name, _ = openings[prefix]
                best_match_length = i
                best_eco = eco
                best_name = name
    
    # book_end_index is the last in-book move index (0-based)
    # If best_match_length is 5, moves 0-4 are in book, so index 4 is last book move
    book_end_index = best_match_length - 1 if best_match_length > 0 else -1
    
    return (book_end_index, best_eco, best_name)


def get_opening_at_move(game_moves: List[str], move_index: int) -> Dict:
    """
    Get opening info at a specific move index.
    
    Args:
        game_moves: Full list of SAN moves from the game
        move_index: Current move index (0-based, counting half-moves)
    
    Returns:
        {
            "in_book": bool,
            "book_end_index": int,  # Last move still in book (-1 if never in book)
            "eco": str | None,
            "name": str | None,
            "current_book_move": int  # Current position within book (1-based for display)
        }
    """
    book_end_index, eco, name = find_opening_for_moves(game_moves)
    
    in_book = move_index <= book_end_index if book_end_index >= 0 else False
    
    return {
        "in_book": in_book,
        "book_end_index": book_end_index,
        "eco": eco,
        "name": name,
        "current_book_move": min(move_index, book_end_index + 1) if book_end_index >= 0 else 0
    }


# Pre-load openings on import
load_openings()
