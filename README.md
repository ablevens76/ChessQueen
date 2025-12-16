# ♛ Chess Queen

**An AI-powered chess training platform** that combines Stockfish analysis with Qwen LLM for natural language coaching. Inspired by Power Chess 98's beloved "Queen" character.

![Chess Queen App](app_screenshot.png)

---

## ✨ Features

### 🎮 Game Import & Review
- **Import games** from Chess.com by username
- **Browse your game history** with result badges (win/loss/draw)
- **Navigate moves** with intuitive ⏮◀▶⏭ controls
- **Professional Lichess-style pieces** (Cburnett SVG set)

### 📊 Game Analysis
- **Stockfish-powered analysis** with move classifications:
  - 💡 Brilliant • ✨ Great • ✓ Good • ?! Inaccuracy • ? Mistake • ?? Blunder
- **Evaluation bar** showing advantage in real-time
- **Captured pieces display** on both sides of the board
- **ECO opening detection** with 3,622 openings from Lichess database
- **Book status indicator** showing when you leave opening theory

### 🎯 Estimated Rating
- **Performance rating estimation** based on your play:
  - "White played like ~1850"
  - "Black played like ~1400"
- Uses average centipawn loss and blunder rate
- Ranges from ~400 to ~2800

### 👑 Queen's Game Summary
- **AI-generated game summary** when you analyze
- Natural language insights about who played better
- Identifies key moments and patterns

### 💬 Queen Chat
- **Interactive AI coach** powered by Qwen
- Ask questions about any position
- Get tactical advice, opening explanations, and game insights
- Casual, encouraging coaching tone

### 📚 Queen's Lesson Mode (NEW!)
- **Interactive opening tutor** with 3,622 openings
- **Search and browse** openings by name or ECO code
- **Choose your side** (White or Black)
- **Queen plays her side** with move-by-move commentary
- **Move validation** - wrong moves get feedback
- **Navigate lesson history** with ⏮◀▶⏭ controls

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Frontend (React + Vite)                   │
│  ┌─────────┐  ┌───────────┐  ┌────────────┐  ┌──────────────┐  │
│  │GameList │  │GameViewer │  │QueenChat   │  │ LessonMode   │  │
│  └────┬────┘  └─────┬─────┘  └──────┬─────┘  └──────┬───────┘  │
└───────┼─────────────┼───────────────┼───────────────┼───────────┘
        │             │               │               │
        ▼             ▼               ▼               ▼
┌─────────────────────────────────────────────────────────────────┐
│                      Backend (FastAPI)                           │
│  ┌─────────┐  ┌───────────┐  ┌────────────┐  ┌──────────────┐  │
│  │ /games  │  │ /review   │  │  /chat     │  │  /lesson     │  │
│  └────┬────┘  └─────┬─────┘  └──────┬─────┘  └──────┬───────┘  │
└───────┼─────────────┼───────────────┼───────────────┼───────────┘
        │             │               │               │
        ▼             ▼               ▼               ▼
┌───────────┐  ┌────────────┐  ┌────────────┐  ┌─────────────────┐
│  SQLite   │  │ Stockfish  │  │ Qwen LLM   │  │ Lichess ECO DB  │
│ (games)   │  │ (analysis) │  │ (via Ollama)│  │ (openings)      │
└───────────┘  └────────────┘  └────────────┘  └─────────────────┘
```

---

## 🚀 Installation

### Prerequisites
- **Python 3.9+**
- **Node.js 18+**
- **Stockfish** chess engine
- **Ollama** with Qwen model

### Step 1: Clone Repository
```bash
git clone https://github.com/ablevens76/ChessQueen.git
cd ChessQueen
```

### Step 2: Install Stockfish
```bash
# Ubuntu/Debian
sudo apt install stockfish

# macOS
brew install stockfish

# Windows
# Download from https://stockfishchess.org/download/
```

### Step 3: Install Ollama & Qwen
```bash
# Install Ollama
curl -fsSL https://ollama.com/install.sh | sh

# Pull Qwen model (14B recommended)
ollama pull qwen2.5:14b

# Or use smaller model for less RAM
ollama pull qwen2.5:7b
```

### Step 4: Backend Setup
```bash
cd ChessTrain/backend

# Install Python dependencies
pip install fastapi uvicorn python-chess requests sqlalchemy

# Start backend (auto-reloads on changes)
cd .. && python -m uvicorn backend.main:app --reload --port 8000
```

### Step 5: Frontend Setup
```bash
cd ChessTrain/frontend

# Install dependencies
npm install

# Start development server
npm run dev
```

### Step 6: Access the App
Open **http://localhost:5173** in your browser.

---

## 📖 Usage Guide

### Importing Games
1. Go to **Home / Import**
2. Enter your Chess.com username
3. Click **Fetch Games**
4. Games are stored locally in SQLite

### Viewing & Analyzing Games
1. Click **My Games** in sidebar
2. Select a game to view
3. Use ⏮◀▶⏭ to navigate moves
4. Click **🎬 Analyze Game** for Stockfish analysis
5. See move classifications and estimated ratings

### Using Queen Chat
1. Open any game
2. The Queen chat appears on the left
3. Ask questions like:
   - "Is this a good move?"
   - "What's the best plan here?"
   - "Explain this opening"

### Learning with Lesson Mode
1. Click **👑 Lesson Mode** in sidebar
2. Search for an opening (e.g., "Sicilian")
3. Select your side (White or Black)
4. Click **Start Lesson**
5. Follow the Queen's guidance
6. Make your moves - she'll correct mistakes

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React 18, Vite, TailwindCSS, Zustand |
| Backend | FastAPI, Python-Chess, SQLAlchemy |
| AI | Stockfish (analysis), Qwen 2.5 via Ollama (chat) |
| Data | SQLite (games), Lichess TSV (openings) |
| Pieces | Lichess Cburnett SVG set |

---

## 📁 Project Structure

```
ChessTrain/
├── backend/
│   ├── main.py              # FastAPI app
│   ├── database.py          # SQLite setup
│   ├── models.py            # SQLAlchemy models
│   ├── routers/
│   │   ├── games.py         # Game import/listing
│   │   ├── analyze.py       # Stockfish analysis
│   │   ├── chat.py          # Queen chat
│   │   ├── review.py        # Game review + ratings
│   │   └── lesson.py        # Lesson mode
│   └── services/
│       ├── queen_chat.py    # Qwen integration
│       ├── game_review.py   # Move classification
│       └── lesson.py        # Opening lessons
├── frontend/
│   ├── src/
│   │   ├── App.jsx          # Routes
│   │   ├── components/
│   │   │   ├── ChessBoard.jsx
│   │   │   ├── EvalBar.jsx
│   │   │   ├── QueenChat.jsx
│   │   │   └── ...
│   │   └── pages/
│   │       ├── GameViewer.jsx
│   │       └── LessonMode.jsx
│   └── public/
│       └── pieces/          # SVG piece images
└── data/
    └── lichess_opening.tsv  # ECO database
```

---

## 🎯 API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/games/import/{username}` | POST | Import games from Chess.com |
| `/api/games` | GET | List all games |
| `/api/game/{id}` | GET | Get single game |
| `/api/chat/queen` | POST | Send message to Queen |
| `/api/chat/analyze` | GET | Get Stockfish evaluation |
| `/api/review/analyze-game` | POST | Full game analysis with ratings |
| `/api/lesson/openings` | GET | List available openings |
| `/api/lesson/start` | POST | Start an opening lesson |
| `/api/lesson/move` | POST | Submit a lesson move |

---

## 🙏 Credits

- **Piece images**: [Lichess Cburnett set](https://github.com/lichess-org/lila) (CC BY-NC-SA 4.0)
- **Opening database**: [Lichess ECO Database](https://github.com/lichess-org/chess-openings)
- **Chess engine**: [Stockfish](https://stockfishchess.org/)
- **LLM**: [Qwen 2.5](https://github.com/QwenLM/Qwen) via [Ollama](https://ollama.com/)
- **Inspiration**: Power Chess 98 by Sierra Entertainment

---

## 📜 License

MIT License - See LICENSE file for details.

---

**Built with ❤️ for chess improvement**
