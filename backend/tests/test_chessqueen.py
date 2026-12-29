from __future__ import annotations

import os
import tempfile
import unittest

import chess
from fastapi.testclient import TestClient

# Isolate tests in a temp SQLite database before importing app
_TMP_DIR = tempfile.TemporaryDirectory()
os.environ["CHESSQUEEN_DB_PATH"] = os.path.join(_TMP_DIR.name, "test_chess_queen.db")

from backend import config, database  # noqa: E402
from backend.main import app  # noqa: E402
from backend.services import chess_math, engine, openings_dag, tactics  # noqa: E402


class TestChessMathAndEngine(unittest.TestCase):
    def setUp(self):
        database.init_db()

    def test_win_percent_sigmoid_properties(self):
        self.assertAlmostEqual(chess_math.score_to_win_percent(0), 50.0, places=3)
        w_pos = chess_math.score_to_win_percent(300, for_white=True)
        b_pos = chess_math.score_to_win_percent(300, for_white=False)
        self.assertAlmostEqual(w_pos + b_pos, 100.0, places=4)
        self.assertGreater(w_pos, 70.0)
        self.assertEqual(chess_math.score_to_win_percent(None, mate_in=3, for_white=True), 100.0)
        self.assertEqual(chess_math.score_to_win_percent(None, mate_in=3, for_white=False), 0.0)

    def test_move_and_game_accuracy(self):
        self.assertGreaterEqual(chess_math.move_accuracy(50.0, 50.0), 99.0)
        self.assertLess(chess_math.move_accuracy(50.0, 20.0), 35.0)
        ga = chess_math.game_accuracy([50.0, 52.0, 48.0, 60.0], [95.0, 92.0, 88.0, 96.0])
        self.assertGreater(ga, 88.0)
        self.assertLessEqual(ga, 100.0)

    def test_performance_rating_smooth_monotonic_and_ci(self):
        low = chess_math.estimate_performance_rating([55.0] * 15, [150] * 15)
        mid = chess_math.estimate_performance_rating([80.0] * 15, [45] * 15)
        high = chess_math.estimate_performance_rating([95.0] * 15, [12] * 15)
        self.assertLess(low["rating"], mid["rating"])
        self.assertLess(mid["rating"], high["rating"])
        self.assertTrue(high["reliable"])
        self.assertGreater(high["rating"], 2000)

        short = chess_math.estimate_performance_rating([95.0] * 3, [5] * 3)
        self.assertFalse(short["reliable"])
        self.assertGreater(short["ci"], high["ci"])

    def test_checkmate_delivered_is_never_blunder(self):
        # White delivers Scholar's mate on f7
        pgn = """[Event "Mate Test"]
[White "W"]
[Black "B"]
[Result "1-0"]

1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0"""
        from backend.services.game_review import analyze_full_game

        res = analyze_full_game(pgn, depth=2)
        last = res["moves"][-1]
        self.assertEqual(last["move"], "Qxf7#")
        self.assertEqual(last["win_after"], 100.0)
        self.assertEqual(last["cp_loss"], 0)
        self.assertNotEqual(last["classification"], "blunder")
        self.assertIn("checkmate", last["motifs"])

    def test_fallback_engine_finds_mate_in_one(self):
        board = chess.Board("r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4")
        fb = engine.FallbackChessEngine()
        ev = fb.analyse(board, depth=2, multipv=2)
        self.assertEqual(ev.best_move_uci, "h5f7")
        self.assertEqual(ev.mate_in, 1)

    def test_zobrist_transposition_detection(self):
        dag = openings_dag.get_opening_dag()
        a = dag.detect_opening(["d4", "Nf6", "c4", "e6", "Nc3", "d5"])
        b = dag.detect_opening(["d4", "d5", "c4", "e6", "Nc3", "Nf6"])
        self.assertIsNotNone(a["eco"])
        self.assertEqual(a["eco"], b["eco"])
        self.assertEqual(a["name"], b["name"])

    def test_tactics_detects_hanging_and_pin_and_fork(self):
        # Hanging knight on e4 attacked by White queen on e1
        b_hang = chess.Board("4k3/8/8/8/4n3/8/8/4Q2K b - - 0 1")
        hanging = tactics.detect_hanging_pieces(b_hang, color=chess.BLACK)
        self.assertTrue(any(h["square"] == "e4" for h in hanging))

        # Knight on e2 pinned to King on e1 by Black rook on e8
        b_pin = chess.Board("4r2k/8/8/8/8/8/4N3/4K3 w - - 0 1")
        pins = tactics.detect_pins(b_pin)
        self.assertTrue(any(p["square"] == "e2" for p in pins))

        # Royal knight fork Nc7+ forking King on e8 and Rook on a8
        b_fork = chess.Board("r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1")
        fork_targets = tactics.detect_fork_after_move(b_fork, chess.Move.from_uci("b5c7"))
        self.assertGreaterEqual(len(fork_targets), 2)

    def test_lesson_target_scoped_and_castling_hint(self):
        # Wrong move in Sicilian lesson should be rejected even though e5 is in global book!
        res = openings_dag.submit_lesson_move(
            moves_played=["e4"],
            user_move="e5",
            opening_name="Sicilian Defense",
            target_moves=["e4", "c5", "Nf3"],
            hint_level=2,
        )
        self.assertFalse(res["valid"])
        self.assertTrue(res["is_sideline"])

        # Castling hint must NOT say "The piece wants to move here."
        hint_castling = openings_dag._socratic_hint("O-O", hint_level=2)
        self.assertIn("castle", hint_castling.lower())
        self.assertNotIn("The piece wants to move", hint_castling)


class TestApiAndSecurity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        database.init_db()
        cls.client = TestClient(app)

    def test_health_endpoint(self):
        r = self.client.get("/api/health")
        self.assertEqual(r.status_code, 200)
        data = r.json()
        self.assertEqual(data["status"], "ok")
        self.assertGreater(data["openings_loaded"], 3000)

    def test_missing_game_returns_404_not_500(self):
        r = self.client.get("/api/game/does-not-exist-xyz")
        self.assertEqual(r.status_code, 404)

    def test_invalid_username_and_bounds_rejected(self):
        r_bad_user = self.client.post("/api/sync/../../admin")
        self.assertIn(r_bad_user.status_code, (400, 404))

        r_bad_user2 = self.client.post("/api/sync/bad$name!")
        self.assertEqual(r_bad_user2.status_code, 400)

        r_bad_depth = self.client.post(
            "/api/review/analyze-game",
            json={"pgn_text": "1. e4 e5", "depth": 99},
        )
        self.assertEqual(r_bad_depth.status_code, 422)

        r_bad_fen = self.client.get("/api/analyze/opening", params={"fen": "not-a-fen"})
        self.assertEqual(r_bad_fen.status_code, 400)

    def test_end_to_end_demo_review_chat_insights_puzzles(self):
        # 1. Seed offline demo pack
        r_seed = self.client.post("/api/games/seed-demo")
        self.assertEqual(r_seed.status_code, 200)
        games = r_seed.json()
        self.assertGreaterEqual(len(games), 3)
        opera = next(g for g in games if g["id"] == "demo-opera-game-1858")

        # 2. Full review (first run computes, second run returns cached!)
        r_rev1 = self.client.post(
            "/api/review/analyze-game",
            json={
                "pgn_text": opera["pgn_text"],
                "white_name": opera["white_username"],
                "black_name": opera["black_username"],
                "depth": 2,
                "game_id": opera["id"],
            },
        )
        self.assertEqual(r_rev1.status_code, 200)
        rev1 = r_rev1.json()
        self.assertFalse(rev1["cached"])
        self.assertEqual(rev1["moves"][-1]["move"], "Rd8#")
        self.assertEqual(rev1["moves"][-1]["win_after"], 100.0)
        self.assertNotEqual(rev1["moves"][-1]["classification"], "blunder")

        r_rev2 = self.client.post(
            "/api/review/analyze-game",
            json={
                "pgn_text": opera["pgn_text"],
                "white_name": opera["white_username"],
                "black_name": opera["black_username"],
                "depth": 2,
                "game_id": opera["id"],
            },
        )
        self.assertEqual(r_rev2.status_code, 200)
        self.assertTrue(r_rev2.json()["cached"])

        # 3. Offline Queen Chat works with zero Ollama!
        r_chat = self.client.post(
            "/api/chat/queen",
            json={
                "message": "What's the threat here?",
                "fen": "4k3/8/8/8/4n3/8/8/4Q2K b - - 0 1",
                "pgn": "",
                "move_number": 10,
                "total_moves": 20,
            },
        )
        self.assertEqual(r_chat.status_code, 200)
        self.assertIn("e4", r_chat.json()["response"])
        self.assertNotIn("Error connecting to Qwen", r_chat.json()["response"])

        # 4. Insights endpoint aggregates games & reviews
        r_ins = self.client.get("/api/insights")
        self.assertEqual(r_ins.status_code, 200)
        self.assertGreaterEqual(r_ins.json()["total_games"], 3)
        self.assertGreaterEqual(r_ins.json()["analyzed_games"], 1)

        # 5. Puzzles endpoint & SM-2 attempt (if any puzzle mined)
        r_puz = self.client.get("/api/puzzles")
        self.assertEqual(r_puz.status_code, 200)
        puzzles = r_puz.json()
        if puzzles:
            p0 = puzzles[0]
            r_att = self.client.post(
                f"/api/puzzles/{p0['id']}/attempt",
                json={"move_uci": p0["best_move_uci"], "used_hint": False},
            )
            self.assertEqual(r_att.status_code, 200)
            self.assertTrue(r_att.json()["correct"])

    def test_pgn_import_and_delete(self):
        pgn = """[Event "Test Import"]
[White "Alice"]
[Black "Bob"]
[Result "1/2-1/2"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 1/2-1/2"""
        r_imp = self.client.post("/api/games/import-pgn", json={"pgn_text": pgn})
        self.assertEqual(r_imp.status_code, 200)
        imported = r_imp.json()
        self.assertEqual(len(imported), 1)
        gid = imported[0]["id"]
        self.assertEqual(imported[0]["eco"], "D35")

        r_del = self.client.delete(f"/api/game/{gid}")
        self.assertEqual(r_del.status_code, 200)
        self.assertTrue(r_del.json()["deleted"])

    def test_adversarial_edge_cases_stalemate_one_move_cors(self):
        # 1. Stalemate position resolves to draw 0.00 / Win% 50.0
        b_stale = chess.Board("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")
        ev = engine.FallbackChessEngine().analyse(b_stale, depth=2)
        self.assertTrue(ev.is_draw)
        self.assertEqual(ev.eval_cp, 0)

        # 2. One-move game review succeeds without division-by-zero
        r_one = self.client.post(
            "/api/review/analyze-game",
            json={"pgn_text": "1. e4 *", "depth": 2},
        )
        self.assertEqual(r_one.status_code, 200)
        self.assertEqual(len(r_one.json()["moves"]), 1)

        # 3. Malformed / empty PGN returns 400
        r_empty = self.client.post("/api/games/import-pgn", json={"pgn_text": "   "})
        self.assertEqual(r_empty.status_code, 400)
        r_no_moves = self.client.post(
            "/api/review/analyze-game",
            json={"pgn_text": '[Event "Empty"] *', "depth": 2},
        )
        self.assertEqual(r_no_moves.status_code, 400)

        # 4. CORS header reflects allowed origin (no wildcard with credentials)
        r_cors = self.client.get(
            "/api/health", headers={"Origin": "http://localhost:5173"}
        )
        self.assertEqual(
            r_cors.headers.get("access-control-allow-origin"), "http://localhost:5173"
        )


if __name__ == "__main__":
    unittest.main()
