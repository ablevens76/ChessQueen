import requests
from datetime import datetime
from typing import List, Optional
from sqlmodel import Session, select
from fastapi import HTTPException
from ..models import Game, Player
from ..database import engine

def fetch_chess_com_archives(username: str) -> List[str]:
    headers = {"User-Agent": "ChessQueen/1.0 (contact: user@example.com)"}
    url = f"https://api.chess.com/pub/player/{username}/games/archives"
    resp = requests.get(url, headers=headers)
    if resp.status_code != 200:
        return []
    return resp.json().get("archives", [])

def parse_pgn_header(pgn: str, header: str) -> str:
    # Simple parser, or use python-chess
    # Quick extraction for standard headers
    import re
    match = re.search(f'\\[{header} "(.*?)"\\]', pgn)
    return match.group(1) if match else "?"

def ingest_games_for_player(username: str):
    archives = fetch_chess_com_archives(username)
    
    # Create or update player
    with Session(engine) as session:
        player = session.get(Player, username)
        if not player:
            player = Player(username=username)
            session.add(player)
        player.last_synced_at = datetime.utcnow()
        session.commit()

    processed_count = 0
    
    for archive_url in archives:
        # We could optimize by checking date, but for now fetch all
        resp = requests.get(archive_url, headers={"User-Agent": "ChessQueen/1.0"})
        if resp.status_code != 200:
            continue
            
        games_data = resp.json().get("games", [])
        
        with Session(engine) as session:
            for g_data in games_data:
                # Ensure it's a PGN game
                if "pgn" not in g_data:
                    continue
                    
                # Setup ID (use URL ID or construct unique one)
                # chess.com URL: https://www.chess.com/game/live/123456
                url = g_data.get("url", "")
                game_id = url.split("/")[-1] if url else str(datetime.now().timestamp())
                
                # Check if exists
                if session.get(Game, game_id):
                    continue
                
                pgn_text = g_data["pgn"]
                white = g_data.get("white", {}).get("username", "?")
                black = g_data.get("black", {}).get("username", "?")
                white_result = g_data.get("white", {}).get("result", "?")
                black_result = g_data.get("black", {}).get("result", "?")
                end_time_ts = g_data.get("end_time", 0)
                
                game_record = Game(
                    id=game_id,
                    url=url,
                    white_username=white,
                    black_username=black,
                    white_result=white_result,
                    black_result=black_result,
                    pgn_text=pgn_text,
                    date_played=datetime.fromtimestamp(end_time_ts)
                )
                session.add(game_record)
                processed_count += 1
            
            session.commit()
            
    return processed_count
