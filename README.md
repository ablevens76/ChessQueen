# ♛ Chess Queen

A personal chess analysis platform that imports your Chess.com games and provides AI-powered coaching using Stockfish and Qwen.

![Chess Queen](frontend/public/chess-asset.png)

## Features

### 🎮 Game Management
- **Chess.com Import** - Sync your games automatically via the Chess.com public API
- **Game List** - Browse all your games with W/L badges, dates, and opponent info
- **Professional Graphics** - Beautiful SVG chess pieces (Lichess Cburnett style)

### 📊 Position Analysis
- **Stockfish Eval Bar** - Real-time evaluation that updates as you navigate (tug-of-war style)
- **Captured Pieces** - Visual display showing material taken by each side
- **ECO Opening Detection** - Identifies openings from 3,600+ lines in the Lichess database
- **Book Break Highlighting** - Shows exactly where you left opening theory with 📕 indicator

### 🤖 AI Chess Coach ("The Queen")
- **Conversational Analysis** - Ask questions about any position in natural language
- **Stockfish + Qwen** - Combines engine analysis with LLM explanation
- **Tactical Insights** - Points out pins, forks, skewers, and potential traps
- **Concrete Variations** - Shows "If Nf3, then Bg4 pins the knight" style analysis

### 🎬 Game Review (Chess.com Style)
- **Full Game Analysis** - Stockfish analyzes every move
- **Move Classification** - 💡 Brilliant, ✨ Great, ✓ Good, ?! Inaccuracy, ? Mistake, ?? Blunder
- **Auto-Play Mode** - Watch the game with narrated commentary (2s per move)
- **Summary Stats** - See total mistakes/blunders at a glance

---

## Architecture

```
ChessTrain/
├── backend/                 # FastAPI Python backend
│   ├── main.py             # App entry point
│   ├── database.py         # SQLite with SQLModel
│   ├── models.py           # Game data models
│   ├── routers/
│   │   ├── sync.py         # Chess.com import endpoints
│   │   ├── games.py        # Game list/detail endpoints
│   │   ├── analysis.py     # ECO opening detection
│   │   ├── chat.py         # Queen chat AI endpoints
│   │   └── review.py       # Full game analysis
│   ├── services/
│   │   ├── ingest.py       # Chess.com API integration
│   │   ├── eco_opening.py  # ECO database matcher
│   │   ├── queen_chat.py   # Stockfish + Qwen chat
│   │   └── game_review.py  # Move classification
│   └── data/
│       ├── a-e.tsv         # Lichess ECO opening database
│       └── book.bin        # Polyglot opening book
│
└── frontend/               # React + Vite frontend
    ├── src/
    │   ├── pages/
    │   │   └── GameViewer.jsx    # Main game analysis view
    │   ├── components/
    │   │   ├── ChessBoard.jsx    # Custom SVG board
    │   │   ├── EvalBar.jsx       # Stockfish eval display
    │   │   ├── CapturedPieces.jsx
    │   │   ├── MoveList.jsx      # With book break highlight
    │   │   ├── QueenChat.jsx     # AI coach interface
    │   │   └── GameReviewPanel.jsx
    │   └── state/
    │       └── store.js          # Zustand global state
    └── public/
        └── pieces/               # Lichess SVG pieces
```

---

## Installation

### Prerequisites
- Python 3.9+
- Node.js 18+
- Stockfish (`sudo apt install stockfish`)
- Ollama with Qwen model

### Backend Setup
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

### Frontend Setup
```bash
cd frontend
npm install
npm run dev
```

### Ollama Setup (for AI Chat)
```bash
# Install Ollama
curl -fsSL https://ollama.com/install.sh | sh

# Pull Qwen model
ollama pull qwen2.5:14b

# Start Ollama server
ollama serve
```

---

## Usage

### 1. Import Your Games
- Go to http://localhost:5173
- Enter your Chess.com username (e.g., "ablevens76")
- Click "Import" to sync your games

### 2. Analyze a Game
- Click any game from the list
- Use ◀ ▶ arrows to navigate moves
- Watch the eval bar change in real-time
- See captured pieces update

### 3. Chat with The Queen
- Ask questions like:
  - "Was this move good?"
  - "What should I have played?"
  - "Is there a trap here?"
- Get tactical analysis with concrete lines

### 4. Full Game Review
- Click "🎬 Analyze Game"
- Wait for Stockfish to analyze every move (~30s)
- Each move gets classified (brilliant/blunder/etc.)
- Click "▶ Play" for auto-narrated review

---

## Configuration

### Default User
Edit `frontend/src/state/store.js`:
```javascript
currentUser: 'YourChessComUsername'
```

### Stockfish Path
Edit `backend/services/queen_chat.py`:
```python
STOCKFISH_PATH = "/usr/games/stockfish"
```

### Ollama URL
Edit `backend/services/queen_chat.py`:
```python
OLLAMA_URL = "http://localhost:11434"
```

---

## Tech Stack

| Component | Technology |
|-----------|------------|
| Frontend | React 18, Vite, TailwindCSS, Zustand |
| Backend | FastAPI, SQLModel, SQLite |
| Chess Logic | python-chess, chess.js |
| AI | Stockfish (engine), Qwen 2.5 14B (LLM via Ollama) |
| Opening Data | Lichess ECO TSV database |

---

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/sync/{username}` | POST | Import games from Chess.com |
| `/api/games` | GET | List all games |
| `/api/game/{id}` | GET | Get game details |
| `/api/analyze/opening/eco` | POST | ECO opening detection |
| `/api/chat/queen` | POST | Chat with AI coach |
| `/api/chat/analyze` | GET | Get Stockfish eval for position |
| `/api/review/analyze-game` | POST | Full game analysis |

---

## Why Chess Queen?

Traditional chess analysis tools show you engine evaluations, but they don't explain *why* a move is good or bad. Chess Queen bridges this gap by:

1. **Combining Engine + AI** - Stockfish provides the raw analysis, Qwen explains it in plain English
2. **Showing Patterns** - Points out tactical motifs, not just "best move"
3. **Tracking Theory** - Know exactly when you left the opening book
4. **Personal Focus** - Your games, your mistakes, your improvement

---

## License

Private project. All rights reserved.

---

## Credits

- Chess pieces: [Lichess Cburnett SVG set](https://github.com/lichess-org/lila)
- Opening database: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings)
- Engine: [Stockfish](https://stockfishchess.org/)
- LLM: [Qwen 2.5](https://github.com/QwenLM/Qwen2.5) via [Ollama](https://ollama.com/)
