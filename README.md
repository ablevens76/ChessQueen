<p align="center">
  <img src="docs/assets/banner.svg" alt="ChessQueen v3.0 — Scientific AI Chess Coach" width="100%" />
</p>

<h1 align="center">♛ ChessQueen v3.0</h1>

<p align="center">
  <strong>A scientific, zero-paywall, local-first AI chess coaching platform combining Lichess Win% accuracy math, deterministic tactical dossiers, Zobrist opening mastery, and SM-2 spaced-repetition drills.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.9%2B-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python 3.9+" />
  <img src="https://img.shields.io/badge/FastAPI-v3.0-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Openings-3%2C622%20Zobrist-10B981?style=for-the-badge" alt="3,622 Zobrist Openings" />
  <img src="https://img.shields.io/badge/Offline%20Ready-Yes-A855F7?style=for-the-badge" alt="Offline Ready" />
  <img src="https://img.shields.io/badge/License-MIT-4ADE80?style=for-the-badge" alt="MIT License" />
</p>

---

## Why ChessQueen v3.0?

Commercial chess reviewers paywall deep game review or give robotic one-liners; free analysis boards give cold `-2.4` numbers without explaining *why*. **ChessQueen v3.0** unifies both worlds — running **100% locally and offline** (zero accounts, zero API keys required).

- **Works in 3 seconds:** Click **⚡ Launch Demo Pack** to immediately review Morphy's Opera Game, a `[%clk]` Blitz Time-Trouble study, and a Queen's Gambit conversion.
- **Dual-Backend Engine:** Automatically uses **Stockfish UCI** (MultiPV=2) when installed, or seamlessly falls back to **`QueenEngine-Py`** (pure-Python Negamax + Alpha-Beta + Quiescence + PeSTO tapered piece-square tables) with SQLite WAL caching.
- **Zero-Hallucination Coach ("The Queen"):** Every square, pin, fork, hanging piece, back-rank risk, and SAN refutation line is computed deterministically via `python-chess` first. Optional **Ollama / Qwen 2.5** only polishes conversational tone inside XML-delimited verified facts.

---

## Scientific Methodology (No Fabricated Metrics)

1. **Expected Win% Sigmoid** *(following Lichess's published model)*:
   $$\text{Win\%}(c) = \frac{100}{1 + e^{-0.00368208 \cdot c}}$$
   Terminal checkmates are resolved explicitly via `board.is_checkmate()` (`100.0%` for the mating side), fixing the classic `Mate(+0) → Blunder` bug.
2. **Per-Move & Volatility-Weighted Game Accuracy**:
   $$\text{Acc}_i = \operatorname{clamp}_{[0, 100]}\!\left(103.1668 \cdot e^{-0.04354 \cdot \Delta W} - 3.1669\right)$$
   Combined across the game as the mean of the **volatility-weighted average** and **harmonic average**.
3. **Move Taxonomy via Win% + MultiPV Gap + SEE**:
   - **Brilliant (`!!`)**: genuine material sacrifice (`SEE ≤ -2`) preserving a competitive/winning position with a non-obvious MultiPV gap (`≥ 8%`).
   - **Great (`!`)**: unique only move (`MultiPV gap ≥ 15%`).
   - **Best / Excellent / Good / Inaccuracy / Mistake / Blunder** calibrated strictly on expected Win% drop.
4. **Empirical-Bayes Performance Rating ± Confidence Interval**:
   Continuous $C^1$-smooth accuracy/capped-ACPL curve shrunk smoothly toward opponent Elo with explicit uncertainty ($\pm \sigma/\sqrt{n_{\text{eff}}}$).

---

## The 3 Signature Innovations

1. **⚡ Blunder Rewind (Active-Recall Mastery Drills):** One click rewinds the board to each serious mistake/blunder, hides the Eval Bar, and challenges you to play the winning move with a **3-tier Socratic Hint Ladder** — while automatically mining serious blunders into an **SM-2 Spaced-Repetition Personal Puzzle Bank**.
2. **🎯 Threat X-Ray & Dual Tactical Arrows:** Toggle live hanging/en-prise overlays (`T` key, <1ms client-side via `chess.js`), view played-vs-best SVG arrows, right-click-drag to draw coaching arrows, and scrub the interactive **Advantage Curve**.
3. **🧬 Weakness Genome & Zobrist Repertoire DAG:** Cross-game analytics track **Phase Accuracy**, **Tactical Blindspot Histograms**, **Tilt Cascade Index**, and **Clock Time-Trouble Drops (<60s)** — linked 1-click straight into target-scoped **Lesson Mode** across **3,622 transposition-proof ECO openings**.

---

## Architecture

```mermaid
flowchart LR
    subgraph UI["Frontend (React 19 + Vite + Tailwind + Zustand)"]
        HUB["Zero-Setup Hub\n(Demo / PGN / Sync)"]
        GV["GameViewer +\nBlunder Rewind"]
        LM["Lesson Mode\n(Target-Scoped)"]
        INS["Weakness Genome +\nSM-2 Puzzle Trainer"]
    end

    subgraph API["Backend (FastAPI + SQLite WAL)"]
        ENG["EngineService\n(Stockfish UCI / PeSTO Alpha-Beta)"]
        MATH["chess_math.py\n(Lichess Win% / Acc / IPR)"]
        TAC["tactics.py\n(SEE / Pins / Forks / Dossier)"]
        DAG["openings_dag.py\n(3,622 Zobrist ECO Graph)"]
        QC["QueenChatService\n(Dossier AI + optional Ollama)"]
    end

    HUB --> API
    GV --> ENG & MATH & TAC
    LM --> DAG
    INS --> MATH & TAC & DAG
    GV --> QC
```

---

## 30-Second Quickstart

### 1. Backend
```bash
pip install -r backend/requirements.txt
python -m uvicorn backend.main:app --reload --port 8000
```
*(Optional: install [Stockfish](https://stockfishchess.org/download/) for deep UCI analysis and/or [Ollama](https://ollama.com/) with `qwen2.5:14b` for LLM conversational tone. ChessQueen works fully without either!)*

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
Open **http://localhost:5173** and click **⚡ Launch Demo Pack & Explore**.

### 3. Run Tests
```bash
# Backend unit, math, security & API integration tests
python -m unittest discover -s backend/tests -v

# Frontend unit tests, lint & production build
cd frontend && npm test && npm run lint && npm run build
```

---

## Key API Endpoints

| Endpoint | Method | Description |
| :--- | :---: | :--- |
| `/api/health` | `GET` | Engine status, Stockfish/Ollama detection, Zobrist opening count |
| `/api/games` | `GET` | List stored games (optional `?username=&limit=`) |
| `/api/games/seed-demo` | `POST` | Seed 3 curated offline demo games |
| `/api/games/import-pgn` | `POST` | Import one or more PGNs directly |
| `/api/sync/{username}` | `POST` | Sync Chess.com or Lichess public archive (`?source=chesscom\|lichess`) |
| `/api/sync/status/{username}` | `GET` | Poll background sync status |
| `/api/review/analyze-game` | `POST` | Single-pass scientific game review (SQLite cached) |
| `/api/chat/queen` | `POST` | Offline-first tactical dossier coaching (+ optional Ollama) |
| `/api/lesson/start` / `/move` | `POST` | Target-scoped Zobrist opening drill with 3-tier hints |
| `/api/insights` | `GET` | Weakness Genome, Tilt Cascade, Time-Trouble & Repertoire stats |
| `/api/puzzles` / `/attempt` | `GET/POST` | Auto-mined personal blunder puzzles with SM-2 scheduling |

---

## Credits & Open-Source Attribution

- **Author:** Aaron Blevens (`ablevens76`)
- **AI Engineering Partner:** Google Antigravity
- **Piece Graphics:** [Lichess Cburnett SVG Set](https://github.com/lichess-org/lila) (CC BY-NC-SA 4.0)
- **Opening Database:** [Lichess ECO Chess Openings](https://github.com/lichess-org/chess-openings) (CC0 1.0 Public Domain)
- **Chess Engine Support:** [Stockfish](https://stockfishchess.org/) (GPLv3) + built-in pure-Python PeSTO fallback
- **Inspiration:** *Power Chess 98* by Sierra Entertainment

Licensed under the [MIT License](LICENSE). See [docs/UPGRADE_AUDIT.md](docs/UPGRADE_AUDIT.md) for the complete v3.0 forensic audit and 3-round ringer report.
