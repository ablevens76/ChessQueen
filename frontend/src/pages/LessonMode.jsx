import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { api } from '../api/client';
import { useGameStore } from '../state/store';
import { sound } from '../utils/sound';
import { STARTING_FEN } from '../utils/chessFormat';
import ChessBoard from '../components/ChessBoard';
import QueenChat from '../components/QueenChat';
import OpeningChat from '../components/OpeningChat';

function computeFens(movesSan) {
  const c = new Chess();
  const fens = [c.fen()];
  for (const san of movesSan) {
    try {
      c.move(san);
      fens.push(c.fen());
    } catch {
      break;
    }
  }
  return fens;
}

export default function LessonMode() {
  const [searchParams] = useSearchParams();
  const soundEnabled = useGameStore((s) => s.soundEnabled);

  const [openings, setOpenings] = useState([]);
  const [searchQuery, setSearchQuery] = useState(searchParams.get('eco') || '');
  const [selectedOpening, setSelectedOpening] = useState(null);
  const [playAs, setPlayAs] = useState(searchParams.get('color') === 'white' ? 'white' : 'black');

  const [lessonActive, setLessonActive] = useState(false);
  const [movesPlayed, setMovesPlayed] = useState([]);
  const [targetMoves, setTargetMoves] = useState([]);
  const [moveIndex, setMoveIndex] = useState(0);
  const [commentary, setCommentary] = useState([]);
  const [lessonComplete, setLessonComplete] = useState(false);
  const [wrongMove, setWrongMove] = useState(false);
  const [hintLevel, setHintLevel] = useState(0);
  const [lastHint, setLastHint] = useState('');
  const [loading, setLoading] = useState(false);

  const commentaryRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    api
      .listOpenings(undefined, controller.signal)
      .then((list) => {
        setOpenings(list);
        const ecoParam = searchParams.get('eco');
        if (ecoParam) {
          const match = list.find((o) => o.eco.toLowerCase() === ecoParam.toLowerCase());
          if (match) setSelectedOpening(match);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [searchParams]);

  useEffect(() => {
    if (commentaryRef.current) {
      commentaryRef.current.scrollTop = commentaryRef.current.scrollHeight;
    }
  }, [commentary]);

  const { filteredOpenings, totalMatches } = useMemo(() => {
    let result = openings;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      result = result.filter(
        (o) => o.name.toLowerCase().includes(q) || o.eco.toLowerCase().includes(q)
      );
    }
    return { filteredOpenings: result.slice(0, 100), totalMatches: result.length };
  }, [openings, searchQuery]);

  // Derived FEN history (eliminates imperative Chess mutation bugs!)
  const fensHistory = useMemo(
    () => (lessonActive ? computeFens(movesPlayed) : selectedOpening ? computeFens(selectedOpening.moves) : [STARTING_FEN]),
    [lessonActive, movesPlayed, selectedOpening]
  );

  const currentFen = lessonActive
    ? fensHistory[Math.min(moveIndex, fensHistory.length - 1)] || STARTING_FEN
    : fensHistory[fensHistory.length - 1] || STARTING_FEN;

  const startLesson = async () => {
    if (!selectedOpening) return;
    setLoading(true);
    setLessonComplete(false);
    setWrongMove(false);
    setHintLevel(0);
    setLastHint('');
    try {
      const data = await api.startLesson({
        opening_eco: selectedOpening.eco,
        opening_name: selectedOpening.name,
        opening_moves: selectedOpening.moves,
        play_as: playAs,
      });
      setMovesPlayed(data.moves_played || []);
      setTargetMoves(data.target_moves || selectedOpening.moves);
      setMoveIndex((data.moves_played || []).length);
      setCommentary([{ role: 'queen', text: data.commentary }]);
      setLessonComplete(Boolean(data.lesson_complete));
      setLessonActive(true);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const onDrop = async (sourceSquare, targetSquare, promotion) => {
    if (!lessonActive || lessonComplete || loading) return false;
    if (moveIndex !== movesPlayed.length) return false;

    const chess = new Chess(currentFen);
    let move;
    try {
      move = chess.move({ from: sourceSquare, to: targetSquare, promotion: promotion || 'q' });
    } catch {
      return false;
    }
    if (!move) return false;

    setLoading(true);
    setWrongMove(false);
    const nextHintLvl = Math.min(3, hintLevel + 1);

    try {
      const res = await api.submitLessonMove({
        moves_played: movesPlayed,
        user_move: move.san,
        opening_name: selectedOpening.name,
        target_moves: targetMoves,
        play_as: playAs,
        move_number: movesPlayed.length + 1,
        hint_level: nextHintLvl,
      });

      if (!res.valid) {
        if (soundEnabled) sound.blunder();
        setWrongMove(true);
        setHintLevel(nextHintLvl);
        setLastHint(res.hint || '');
        setCommentary((prev) => [
          ...prev,
          { role: 'queen', text: res.commentary },
          ...(res.hint ? [{ role: 'hint', text: `Hint (${nextHintLvl}/3): ${res.hint}` }] : []),
        ]);
        return false;
      }

      if (soundEnabled) sound.success();
      setHintLevel(0);
      setLastHint('');
      const newMoves = res.moves_played || [...movesPlayed, move.san];
      setMovesPlayed(newMoves);
      setMoveIndex(newMoves.length);
      setCommentary((prev) => [
        ...prev,
        { role: 'user', text: move.san },
        { role: 'queen', text: res.user_commentary },
        ...(res.queen_move
          ? [
              { role: 'queen_move', text: res.queen_move },
              { role: 'queen', text: res.queen_commentary },
            ]
          : []),
      ]);
      if (res.lesson_complete) {
        setLessonComplete(true);
        if (res.queen_commentary && !res.queen_move) {
          setCommentary((prev) => [...prev, { role: 'queen', text: res.queen_commentary }]);
        }
      }
      return true;
    } catch (err) {
      console.error(err);
      return false;
    } finally {
      setLoading(false);
    }
  };

  const exitLesson = () => {
    setLessonActive(false);
    setMovesPlayed([]);
    setTargetMoves([]);
    setMoveIndex(0);
    setCommentary([]);
    setWrongMove(false);
    setHintLevel(0);
    setLastHint('');
  };

  return (
    <div className="flex h-full min-h-0 bg-slate-950 overflow-hidden">
      {/* Left: Chat */}
      <div className="hidden lg:block w-72 xl:w-80 shrink-0 h-full min-h-0">
        {lessonActive ? (
          <QueenChat
            fen={currentFen}
            pgn={movesPlayed.join(' ')}
            moveNumber={moveIndex}
            totalMoves={targetMoves.length}
          />
        ) : selectedOpening ? (
          <OpeningChat openingName={selectedOpening.name} openingMoves={selectedOpening.pgn} />
        ) : (
          <div className="h-full bg-slate-900 border-r border-slate-800 flex flex-col items-center justify-center text-slate-500 p-6 text-center">
            <div className="text-4xl mb-3">👑</div>
            <p className="text-sm">Select an opening to preview its final position and discuss plans.</p>
          </div>
        )}
      </div>

      {/* Center: Board */}
      <div className="flex-1 min-w-0 min-h-0 overflow-y-auto flex flex-col items-center justify-center p-4 gap-3">
        <div className="text-center">
          <h3 className="text-lg font-bold text-white">
            {selectedOpening ? `${selectedOpening.eco}: ${selectedOpening.name}` : 'Select an opening to begin'}
          </h3>
          {lessonActive ? (
            <div className="text-xs text-slate-400 mt-0.5">
              Ply {moveIndex} of {targetMoves.length} · Playing as {playAs}
            </div>
          ) : (
            selectedOpening && (
              <div className="text-xs text-emerald-400 mt-0.5">
                Previewing line: {selectedOpening.pgn}
              </div>
            )
          )}
        </div>

        <div className="relative w-full flex justify-center">
          <ChessBoard
            position={currentFen}
            orientation={playAs === 'white' ? 'white' : 'black'}
            onPieceDrop={lessonActive && moveIndex === movesPlayed.length && !loading ? onDrop : undefined}
          />
          {loading && (
            <div className="absolute inset-0 bg-slate-950/60 flex flex-col items-center justify-center rounded-lg">
              <div className="w-8 h-8 border-4 border-purple-400 border-t-transparent rounded-full animate-spin mb-2" />
              <span className="text-purple-200 text-xs">Checking line...</span>
            </div>
          )}
        </div>

        {lessonActive && (
          <div className="flex gap-2">
            <button type="button" aria-label="Start" onClick={() => setMoveIndex(0)} disabled={moveIndex === 0} className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 rounded text-white text-sm font-bold">⏮</button>
            <button type="button" aria-label="Previous" onClick={() => setMoveIndex((i) => Math.max(0, i - 1))} disabled={moveIndex === 0} className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 rounded text-white text-sm font-bold">◀</button>
            <button type="button" aria-label="Next" onClick={() => setMoveIndex((i) => Math.min(movesPlayed.length, i + 1))} disabled={moveIndex === movesPlayed.length} className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 rounded text-white text-sm font-bold">▶</button>
            <button type="button" aria-label="End" onClick={() => setMoveIndex(movesPlayed.length)} disabled={moveIndex === movesPlayed.length} className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 rounded text-white text-sm font-bold">⏭</button>
          </div>
        )}

        {wrongMove && lastHint && (
          <div className="max-w-md px-3 py-2 rounded-lg bg-amber-950/60 border border-amber-700/60 text-amber-200 text-xs text-center">
            💡 {lastHint.replace(/\*\*/g, '')}
          </div>
        )}

        {lessonActive && (
          <button type="button" onClick={exitLesson} className="text-xs text-slate-400 hover:text-white">
            ← Exit Lesson
          </button>
        )}
      </div>

      {/* Right: Selector or Notes */}
      <div className="w-80 shrink-0 h-full min-h-0 bg-slate-900 border-l border-slate-800 flex flex-col">
        {lessonActive ? (
          <>
            <div className="p-3 bg-gradient-to-r from-purple-950 to-slate-900 border-b border-slate-800">
              <h3 className="text-sm font-bold text-purple-200">📖 Lesson Notes</h3>
            </div>
            <div ref={commentaryRef} className="flex-1 overflow-y-auto p-3 space-y-2">
              {commentary.map((msg, idx) => (
                <div
                  key={`${msg.role}-${idx}`}
                  className={`p-2.5 rounded-lg text-xs leading-relaxed ${
                    msg.role === 'queen'
                      ? 'bg-purple-950/50 text-purple-100 border border-purple-800/40'
                      : msg.role === 'user'
                      ? 'bg-emerald-950/60 text-emerald-200 font-mono border border-emerald-800/40'
                      : msg.role === 'queen_move'
                      ? 'bg-slate-800 text-slate-200 font-mono'
                      : 'bg-amber-950/60 text-amber-200 border border-amber-800/40'
                  }`}
                >
                  {String(msg.text || '').replace(/\*\*/g, '')}
                </div>
              ))}
              {lessonComplete && (
                <div className="p-3 bg-emerald-950/60 border border-emerald-700/60 rounded-lg text-emerald-200 text-center text-sm font-bold">
                  🎉 Lesson Complete!
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="p-4 bg-gradient-to-r from-purple-950 to-slate-900 border-b border-slate-800">
              <h2 className="text-lg font-bold text-purple-200">👑 Queen&apos;s Lesson</h2>
              <p className="text-xs text-slate-400">
                Target-scoped drills · Zobrist transposition-proof
              </p>
            </div>
            <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3 min-h-0">
              <input
                type="text"
                placeholder="Search openings or ECO (e.g. C50)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full p-2 bg-slate-950 border border-slate-700 rounded-md text-white placeholder-slate-500 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
              />
              <div className="text-[11px] text-slate-500">
                Showing {filteredOpenings.length} of {totalMatches} openings
              </div>

              <div className="flex-1 overflow-y-auto space-y-1.5 min-h-0">
                {filteredOpenings.map((op) => {
                  const key = `${op.eco}-${op.name}-${op.pgn}`;
                  const active =
                    selectedOpening?.eco === op.eco && selectedOpening?.name === op.name;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedOpening(op)}
                      className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                        active
                          ? 'bg-purple-900/60 border-purple-500 text-white'
                          : 'bg-slate-800/70 border-slate-800 hover:bg-slate-800 text-slate-200'
                      }`}
                    >
                      <div className="font-semibold text-xs truncate">
                        <span className="text-emerald-400 font-mono mr-1.5">{op.eco}</span>
                        {op.name}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate font-mono mt-0.5">{op.pgn}</div>
                    </button>
                  );
                })}
              </div>

              {selectedOpening && (
                <div className="pt-2 border-t border-slate-800 space-y-2.5 shrink-0">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPlayAs('white')}
                      className={`flex-1 py-2 rounded-md text-xs font-bold border ${
                        playAs === 'white'
                          ? 'bg-slate-100 text-slate-900 border-white'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}
                    >
                      ♔ White
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlayAs('black')}
                      className={`flex-1 py-2 rounded-md text-xs font-bold border ${
                        playAs === 'black'
                          ? 'bg-slate-950 text-white border-purple-400'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}
                    >
                      ♚ Black
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={startLesson}
                    disabled={loading}
                    className="w-full py-2.5 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-lg text-sm transition-colors disabled:opacity-50"
                  >
                    {loading ? 'Starting...' : 'Start Opening Drill'}
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
