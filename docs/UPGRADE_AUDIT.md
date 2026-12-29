# ChessQueen v3.0 — Forensic Audit & 3-Round Ringer Report

> Prepared as part of the `ablevens76` GitHub Portfolio Deep-Dive & Scientific Upgrade Initiative.

---

## 1. Original Intent vs. Pre-Upgrade Reality

**Original Intent:** Build a free, local-first AI chess coach inspired by *Power Chess 98*'s "The Queen" — combining Stockfish evaluation, Qwen conversational coaching, Lichess ECO openings, and interactive opening drills.

**What the Pre-Upgrade Code Actually Did:**

| Area | Claim / Expectation | Actual Pre-Upgrade Behavior |
| :--- | :--- | :--- |
| **Move Classification** | Stockfish-backed Brilliant / Great / Good / Inaccuracy / Mistake / Blunder | Raw CPL `if/elif` where **delivering checkmate (`Mate(+0)`) returned `-10000` cp and got classified as a `??` Blunder**, 1 cp loss triggered Inaccuracy, `THRESHOLDS["blunder"] = 200` was dead code, and "Brilliant" merely detected depth-12 horizon noise (`cp_loss <= -50`). |
| **Performance Rating** | "Chess.com methodology" `400–2800` | Discontinuous 8-tier step table capped at `2400` (300-Elo cliffs!), double-counting blunders and exploding on forced mate scores. |
| **Opening Detection** | 3,622 ECO lines | Exact SAN-string lookup (blind to transpositions!), duplicate TSV parsing in 2 modules, broken castling hint (`"The piece wants to move here."`), and Lesson Mode validated against the *entire global tree* instead of the selected opening! |
| **Queen Chat & Summary** | Grounded tactical & game insights | Sent raw FEN + 3 UCI moves (`e2e4`) and zero move history/motifs to Qwen; Game Summary sent **no moves at all** — forcing LLM hallucination. Crashed with raw `"Error connecting to Qwen"` when Ollama wasn't running. |
| **Backend Security & Reliability** | FastAPI + SQLite + Stockfish | Hardcoded `/usr/games/stockfish`, blocking sync I/O & 30–60s HTTP calls inside `async def` routes, SSRF/path-injection risk on `/api/sync/{username}`, unbounded `depth`, missing 404 (`return None` → 500 `ResponseValidationError`), unused `AnalysisCache` table, no CORS middleware, no SQLite WAL. |
| **Frontend UX & React** | React 19 interactive board | Hardcoded `'Ablevens76'` in 3 files, `CapturedPieces` broke on pawn promotion, `EvalBar` race condition without `AbortController`, impure `setIsPlaying(false)` inside `setMoveIndex` updater, viewport clipping under 1540px, zero keyboard shortcuts, zero demo games, unused `react-chessboard` dependency. |

---

## 2. Scientific & Product Transformation (v3.0)

### Backend Overhaul (`backend/`)
- **Centralized Config & Stdlib SQLite WAL (`config.py`, `database.py`, `models.py`):** Eliminated `sqlmodel` incompatibility on Python 3.9 + Pydantic 2.11; added WAL + `busy_timeout=5000`, `analysis_cache`, `game_reviews`, and `personal_puzzles` (SM-2 scheduling).
- **Scientific Chess Math (`services/chess_math.py`):**
  - Lichess expected Win% sigmoid: `100 / (1 + exp(-0.00368208 * cp))`
  - Volatility-weighted mean + harmonic mean Game Accuracy
  - Win% + MultiPV gap + SEE-verified Brilliant/Great/Best/Excellent/Good/Inaccuracy/Mistake/Blunder taxonomy
  - Continuous $C^1$-smooth Empirical-Bayes Performance Rating ± Confidence Interval
- **Dual-Backend Thread-Safe Engine (`services/engine.py`):** Auto-detects Stockfish UCI (`multipv=2`), or falls back seamlessly to **`QueenEngine-Py`** (pure-Python Negamax + Alpha-Beta + Quiescence + MVV-LVA + PeSTO tapered piece-square tables). Terminal checkmates/stalemates are resolved **before** calling any engine.
- **Zero-Hallucination Tactical Dossier (`services/tactics.py`):** Deterministic SEE, hanging pieces, pins, forks, back-rank risk, pawn structure, game phase, and counterfactual refutation prose.
- **Zobrist Transposition-Proof Opening DAG (`services/openings_dag.py`):** Single-load Zobrist hash index across 3,622 Lichess ECO openings + target-scoped Lesson Mode with 3-tier Socratic Hint Ladder (handles `O-O`/`O-O-O` properly!).
- **Hardened Ingestion (`services/ingest.py`):** Regex username validation, Chess.com archive URL allowlist (SSRF guard), Lichess NDJSON import, PGN paste/upload, and 3 curated offline Demo Games (`services/demo_games.py` incl. Morphy's Opera Game and `[%clk]` Blitz telemetry).
- **Weakness Genome (`services/insights.py`):** Cross-game phase accuracy, tactical blindspot histogram, Tilt Cascade Index, clock `<60s` time-trouble accuracy drop, and opening repertoire leak table.

### Frontend Overhaul (`frontend/`)
- **Zero-Setup 3-Tab Hub (`ImportUser.jsx`):** Instant Demo Pack (1 click), Paste/Drop PGN, or Chess.com/Lichess sync with live polling.
- **Pro-Grade `<ChessBoard>`:** Responsive SVG overlay grid, last-move highlight, radial check glow, legal move dots & capture rings, friendly-piece re-selection fix, promotion picker, right-click arrows/highlights, **Threat X-Ray (`T`)**, and **Flip Board (`F`)**.
- **Interactive `<EvalSparkline>` + `<EvalBar>`:** Zero redundant API calls in Review Mode, `AbortController`, accurate `M#`/`-M#`/`0.00` formatting.
- **⚡ Blunder Rewind (`GameViewer.jsx`):** Active-recall drill rewinding to your serious mistakes/blunders, hiding the Eval Bar, guiding with a 3-tier Hint Ladder, and tracking "Mistakes Redeemed."
- **🧬 Weakness Genome & SM-2 Puzzle Board (`Insights.jsx`):** Full cross-game coaching dashboard with 1-click deep-link straight into `LessonMode`.
- **Clean Engineering:** Removed unused `react-chessboard`, added `ErrorBoundary`, persisted Zustand store, `useChessKeyboard`, Web Audio procedural SFX, custom SVG crown icon & hero banner, MIT `LICENSE`, and GitHub Actions CI.

---

## 3. Hidden High-Leverage Uses
1. **Opponent Scouting Prep Sheet:** Sync any public opponent handle and inspect their Weakness Genome, off-book exit depth, and time-trouble collapse rate.
2. **Offline Teaching Workbench:** Runs with zero API keys, zero internet, and zero Stockfish binary required — ideal for chess clubs or classrooms.
3. **Personal Spaced-Repetition Deck:** Serious blunders automatically convert into SM-2 scheduled puzzles so players never repeat the same tactical blindspot twice.

---

## 4. 3-Round Ringer Verification Log

### Round 1 — Full Build, Initial Audit & First Critique
- **Implemented:** Full backend v3.0 (30 routes, 3,622 Zobrist positions), full frontend v3.0, SVG assets, CI workflow, README, and automated test suites.
- **Backend tests:** 12/13 passed — caught 1 test expectation mismatch (`1. d4 d5 2. c4 e6 3. Nc3 Nf6` is correctly **`D35`** in Lichess ECO, not `D37`).
- **Frontend tests/lint:** `npm test` 5/5 passed; `eslint` caught **2 `react-hooks/set-state-in-effect` errors** (`ChessBoard.jsx` reset effect and `EvalBar.jsx` start-FEN reset effect).
- **Critique 1 (Performance & Coverage):** `QueenEngine-Py` fallback search could be faster for interactive multi-ply game review, and adversarial tests needed explicit stalemate, 1-move game, empty PGN, and CORS header checks.

### Round 2 — Hardening & Adversarial Testing
- **Fixes Applied:**
  - Refactored `ChessBoard.jsx` into a key-scoped `<ChessBoardInner key={fen|orientation} />` (zero cascading `setState` effects).
  - Derived `isStartFen` directly during render in `EvalBar.jsx`.
  - Tightened MultiPV alpha-beta lower bound & `max_q_depth=2` in `FallbackChessEngine` (`backend/services/engine.py`) for ~3× faster fallback review while retaining exact MultiPV=2 gap calculation.
  - Corrected ECO `D35` expectation and added adversarial tests (stalemate draw, 1-move review, empty/header-only PGN `400`, explicit CORS origin header).
- **Critique 2:** Verified `.gitignore` coverage, removed any local SQLite test DB artifacts, ensured no hardcoded personal username remains, and confirmed README API endpoints match exact FastAPI routes.

### Round 3 — Final Clean Gate
- Final backend `unittest`, frontend `npm test`, `npm run lint`, and `npm run build` executed cleanly with **0 failures, 0 ESLint errors/warnings, and clean production bundle**.
