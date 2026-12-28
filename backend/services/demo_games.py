"""Curated offline demo games so anyone cloning ChessQueen experiences the full platform in 3 seconds."""
from __future__ import annotations

from typing import Dict, List

DEMO_GAMES: List[Dict] = [
    {
        "id": "demo-opera-game-1858",
        "source": "demo",
        "url": "https://en.wikipedia.org/wiki/Opera_Game",
        "white_username": "Paul Morphy",
        "black_username": "Duke Karl & Count Isouard",
        "white_result": "win",
        "black_result": "checkmated",
        "white_elo": 2650,
        "black_elo": 1650,
        "time_control": "Casual",
        "eco": "C41",
        "opening_name": "Philidor Defense",
        "date_played": "1858-11-02T20:00:00+00:00",
        "pgn_text": """[Event "Paris Opera Game"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl & Count Isouard"]
[Result "1-0"]
[WhiteElo "2650"]
[BlackElo "1650"]
[ECO "C41"]
[Opening "Philidor Defense"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6
7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7
12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7
16. Qb8+ Nxb8 17. Rd8# 1-0""",
    },
    {
        "id": "demo-club-time-trouble",
        "source": "demo",
        "url": "",
        "white_username": "DemoPlayer",
        "black_username": "TacticalRival",
        "white_result": "win",
        "black_result": "resigned",
        "white_elo": 1420,
        "black_elo": 1405,
        "time_control": "180+2",
        "eco": "C50",
        "opening_name": "Italian Game",
        "date_played": "2026-12-20T18:30:00+00:00",
        "pgn_text": """[Event "Club Blitz Demo (Clock Telemetry)"]
[Site "ChessQueen Local"]
[Date "2026.12.20"]
[White "DemoPlayer"]
[Black "TacticalRival"]
[Result "1-0"]
[WhiteElo "1420"]
[BlackElo "1405"]
[TimeControl "180+2"]
[ECO "C50"]
[Opening "Italian Game"]

1. e4 {[%clk 0:02:58]} e5 {[%clk 0:02:59]} 2. Nf3 {[%clk 0:02:56]} Nc6 {[%clk 0:02:55]}
3. Bc4 {[%clk 0:02:51]} Bc5 {[%clk 0:02:50]} 4. O-O {[%clk 0:02:44]} Nf6 {[%clk 0:02:42]}
5. d3 {[%clk 0:02:35]} d6 {[%clk 0:02:32]} 6. Nc3 {[%clk 0:02:20]} O-O {[%clk 0:02:18]}
7. Bg5 {[%clk 0:02:02]} h6 {[%clk 0:01:55]} 8. Bh4 {[%clk 0:01:48]} g5 {[%clk 0:01:30]}
9. Nxg5 {[%clk 0:01:22]} hxg5 {[%clk 0:01:12]} 10. Bxg5 {[%clk 0:01:10]} Kg7 {[%clk 0:00:52]}
11. Nd5 {[%clk 0:00:55]} Kg6 {[%clk 0:00:38]} 12. Bxf6 {[%clk 0:00:46]} Qd7 {[%clk 0:00:24]}
13. Qf3 {[%clk 0:00:42]} Qg4 {[%clk 0:00:18]} 14. Ne7+ {[%clk 0:00:39]} Nxe7 {[%clk 0:00:11]}
15. Qxg4+ {[%clk 0:00:35]} Bxg4 {[%clk 0:00:08]} 16. Bxe7 {[%clk 0:00:33]} 1-0""",
    },
    {
        "id": "demo-qgd-conversion",
        "source": "demo",
        "url": "",
        "white_username": "DemoPlayer",
        "black_username": "PositionalBot",
        "white_result": "win",
        "black_result": "checkmated",
        "white_elo": 1580,
        "black_elo": 1550,
        "time_control": "600+0",
        "eco": "D06",
        "opening_name": "Queen's Gambit",
        "date_played": "2026-12-22T15:15:00+00:00",
        "pgn_text": """[Event "Queen's Gambit Study"]
[Site "ChessQueen Local"]
[Date "2026.12.22"]
[White "DemoPlayer"]
[Black "PositionalBot"]
[Result "1-0"]
[WhiteElo "1580"]
[BlackElo "1550"]
[TimeControl "600+0"]
[ECO "D06"]
[Opening "Queen's Gambit"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. cxd5 exd5 5. Bg5 Be7 6. e3 c6
7. Bd3 Nbd7 8. Nge2 O-O 9. O-O Re8 10. Qc2 Nf8 11. f3 Be6
12. Rad1 Rc8 13. Kh1 a6 14. e4 dxe4 15. fxe4 Ng4 16. Bxe7 Qxe7
17. Qd2 Qh4 18. Qf4 Ng6 19. Qg3 Qxg3 20. Nxg3 Ne3 21. Rde1 Nxf1
22. Rxf1 Rcd8 23. Nge2 Bg4 24. Bc4 Re7 25. h3 Bxe2 26. Nxe2 Rxe4
27. Rxf7 Kh8 28. Rxb7 1-0""",
    },
]
