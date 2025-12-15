import chess
import chess.polyglot
import os

BOOK_PATH = "ChessTrain/backend/data/book.bin"

def get_opening_info(fen: str):
    """
    Check if the position matches a known book move.
    Returns: { "is_book": bool, "opening_name": str | None, "moves": [] }
    """
    board = chess.Board(fen)
    
    if not os.path.exists(BOOK_PATH):
        return {"is_book": False, "opening_name": None, "moves": []}

    try:
        with chess.polyglot.open_reader(BOOK_PATH) as reader:
            entries = list(reader.find_all(board))
            if not entries:
                return {"is_book": False, "opening_name": None, "moves": []}
            
            # If in book, we can return next possible moves
            moves = []
            for entry in entries:
                moves.append({
                    "move": entry.move.uci(),
                    "weight": entry.weight,
                    "learn": entry.learn
                })
            
            # We don't have opening names in a simple polyglot book usually, 
            # they are just moves. The ECO classifier is needed for names.
            # But the presence of entries means we are "In Book".
            return {"is_book": True, "opening_name": None, "moves": moves}
    except Exception as e:
        print(f"Book error: {e}")
        return {"is_book": False, "opening_name": None, "moves": []}
