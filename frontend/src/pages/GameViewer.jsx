import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { api } from '../api/client';
import { useGameStore } from '../state/store';
import { useChessKeyboard } from '../hooks/useChessKeyboard';
import { sound } from '../utils/sound';
import {
  STARTING_FEN,
  parsePgnTimeline,
  parseUciMove,
  plyToMoveLabel,
} from '../utils/chessFormat';
import ChessBoard from '../components/ChessBoard';
import MoveList from '../components/MoveList';
import QueenChat from '../components/QueenChat';
import EvalBar from '../components/EvalBar';
import CapturedPieces from '../components/CapturedPieces';
import GameReviewPanel from '../components/GameReviewPanel';

export default function GameViewer() {
  const { gameId } = useParams();
  const navigate = useNavigate();

  const currentUser = useGameStore((s) => s.currentUser);
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const showThreats = useGameStore((s) => s.showThreats);
  const toggleThreats = useGameStore((s) => s.toggleThreats);
  const reviewCache = useGameStore((s) => s.reviewCache);
  const setReviewCache = useGameStore((s) => s.setReviewCache);

  const [gameData, setGameData] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [timeline, setTimeline] = useState({
    fens: [STARTING_FEN],
    lastMoves: [null],
    inCheckSquares: [null],
    sanMoves: [],
    verboseMoves: [],
  });
  const [moveIndex, setMoveIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [openingInfo, setOpeningInfo] = useState({ bookEndIndex: -1, eco: null, name: null });

  const [reviewMode, setReviewMode] = useState(false);
  const [gameAnalysis, setGameAnalysis] = useState([]);
  const [gameSummary, setGameSummary] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const playIntervalRef = useRef(null);

  // Blunder Rewind active-recall drill state
  const [drillActive, setDrillActive] = useState(false);
  const [drillQueue, setDrillQueue] = useState([]);
  const [drillIdx, setDrillIdx] = useState(0);
  const [drillHintLevel, setDrillHintLevel] = useState(0);
  const [drillFeedback, setDrillFeedback] = useState('');
  const [drillRedeemed, setDrillRedeemed] = useState(0);

  // Load game once per gameId and reset game-scoped state cleanly
  useEffect(() => {
    if (!gameId) return;
    const controller = new AbortController();
    setErrorMsg('');
    setGameData(null);
    setReviewMode(false);
    setIsPlaying(false);
    setDrillActive(false);

    const cached = reviewCache[gameId];
    setGameAnalysis(cached?.moves || []);
    setGameSummary(cached?.summary || null);

    api
      .getGame(gameId, controller.signal)
      .then((data) => {
        setGameData(data);
        const parsed = parsePgnTimeline(data.pgn_text);
        setTimeline(parsed);
        setMoveIndex(parsed.sanMoves.length);
        const u = currentUser.toLowerCase();
        setIsFlipped(Boolean(u && data.black_username?.toLowerCase() === u));

        api
          .analyzeOpeningEco(parsed.sanMoves, controller.signal)
          .then((res) =>
            setOpeningInfo({
              bookEndIndex: res.book_end_index ?? -1,
              eco: res.eco ?? data.eco ?? null,
              name: res.name ?? data.opening_name ?? null,
            })
          )
          .catch(() => {});
      })
      .catch((err) => {
        if (err.name !== 'CanceledError' && err.code !== 'ERR_CANCELED') {
          setErrorMsg(err.response?.data?.detail || 'Could not load game.');
        }
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId]);

  // Pure auto-play effect (no side effects inside state updater!)
  useEffect(() => {
    if (isPlaying && reviewMode && !drillActive) {
      playIntervalRef.current = setInterval(() => {
        setMoveIndex((prev) => Math.min(timeline.sanMoves.length, prev + 1));
      }, 1700);
    }
    return () => {
      if (playIntervalRef.current) clearInterval(playIntervalRef.current);
    };
  }, [isPlaying, reviewMode, drillActive, timeline.sanMoves.length]);

  useEffect(() => {
    if (isPlaying && moveIndex >= timeline.sanMoves.length) {
      setIsPlaying(false);
    }
  }, [isPlaying, moveIndex, timeline.sanMoves.length]);

  const playMoveSound = useCallback(
    (idx) => {
      if (!soundEnabled || idx <= 0) return;
      const mv = timeline.verboseMoves[idx - 1];
      if (!mv) return;
      if (timeline.inCheckSquares[idx]) sound.check();
      else if (mv.captured) sound.capture();
      else sound.move();
    },
    [soundEnabled, timeline]
  );

  const stepTo = useCallback(
    (targetIdx) => {
      const clamped = Math.max(0, Math.min(timeline.sanMoves.length, targetIdx));
      setMoveIndex(clamped);
      playMoveSound(clamped);
    },
    [timeline.sanMoves.length, playMoveSound]
  );

  const goStart = useCallback(() => stepTo(0), [stepTo]);
  const goBack = useCallback(() => stepTo(moveIndex - 1), [stepTo, moveIndex]);
  const goForward = useCallback(() => stepTo(moveIndex + 1), [stepTo, moveIndex]);
  const goEnd = useCallback(() => stepTo(timeline.sanMoves.length), [stepTo, timeline.sanMoves.length]);
  const toggleFlip = useCallback(() => setIsFlipped((f) => !f), []);
  const togglePlay = useCallback(() => {
    if (reviewMode && !drillActive) setIsPlaying((p) => !p);
  }, [reviewMode, drillActive]);

  useChessKeyboard({
    onPrev: goBack,
    onNext: goForward,
    onStart: goStart,
    onEnd: goEnd,
    onTogglePlay: togglePlay,
    onFlip: toggleFlip,
    onToggleThreats: toggleThreats,
    enabled: !drillActive,
  });

  const startReview = async (force = false) => {
    if (!gameData) return;
    setReviewMode(true);
    setDrillActive(false);

    if (!force && gameAnalysis.length > 0 && gameSummary) {
      return;
    }

    setIsAnalyzing(true);
    try {
      const data = await api.reviewGame({
        pgn_text: gameData.pgn_text,
        white_name: gameData.white_username,
        black_name: gameData.black_username,
        white_elo: gameData.white_elo || undefined,
        black_elo: gameData.black_elo || undefined,
        depth: 12,
        game_id: gameData.id,
        force,
      });
      setGameAnalysis(data.moves || []);
      setGameSummary(data.summary || null);
      setReviewCache(gameData.id, data);
      if (data.summary?.eco) {
        setOpeningInfo({
          bookEndIndex: data.summary.book_end_index ?? -1,
          eco: data.summary.eco,
          name: data.summary.opening_name,
        });
      }
      setMoveIndex(0);
    } catch (err) {
      console.error('Analysis failed:', err);
      setErrorMsg(err.response?.data?.detail || 'Game analysis failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Mistakes eligible for Blunder Rewind active-recall drilling
  const drillCandidates = useMemo(
    () =>
      gameAnalysis.filter(
        (m) =>
          !m.is_book &&
          (m.classification === 'mistake' || m.classification === 'blunder') &&
          m.best_move_uci
      ),
    [gameAnalysis]
  );

  const startDrill = () => {
    if (drillCandidates.length === 0) return;
    setDrillQueue(drillCandidates);
    setDrillIdx(0);
    setDrillHintLevel(0);
    setDrillFeedback('');
    setDrillRedeemed(0);
    setIsPlaying(false);
    setDrillActive(true);
  };

  const currentDrill = drillActive ? drillQueue[drillIdx] : null;

  const handleDrillDrop = (from, to, promotion) => {
    if (!currentDrill) return false;
    const chess = new Chess(currentDrill.fen_before);
    let moved;
    try {
      moved = chess.move({ from, to, promotion: promotion || 'q' });
    } catch {
      return false;
    }
    if (!moved) return false;
    const uci = `${from}${to}${moved.promotion || ''}`;
    if (uci === currentDrill.best_move_uci) {
      if (soundEnabled) sound.success();
      setDrillRedeemed((r) => r + 1);
      setDrillFeedback(`✓ Nailed it! **${currentDrill.best_move}** was the best move.`);
      return true;
    }
    if (soundEnabled) sound.blunder();
    setDrillFeedback(`Not quite — ${moved.san} misses the tactic. Try again or take a hint!`);
    return false;
  };

  const advanceDrill = () => {
    if (drillIdx + 1 >= drillQueue.length) {
      setDrillActive(false);
      setDrillFeedback('');
      return;
    }
    setDrillIdx((i) => i + 1);
    setDrillHintLevel(0);
    setDrillFeedback('');
  };

  const orientation = isFlipped ? 'black' : 'white';
  const activeFen = currentDrill ? currentDrill.fen_before : timeline.fens[moveIndex] || STARTING_FEN;
  const activeLastMove = currentDrill
    ? currentDrill.move_index > 0
      ? timeline.lastMoves[currentDrill.move_index]
      : null
    : timeline.lastMoves[moveIndex];
  const activeCheckSq = currentDrill ? null : timeline.inCheckSquares[moveIndex];
  const currentAnalysisMove =
    reviewMode && !drillActive && moveIndex > 0 ? gameAnalysis[moveIndex - 1] : null;

  // Dual SVG tactical arrows: crimson = blunder played, emerald = engine best move
  const boardArrows = useMemo(() => {
    if (currentDrill) {
      if (drillHintLevel >= 2) {
        const bm = parseUciMove(currentDrill.best_move_uci);
        if (bm) return [{ from: bm.from, to: bm.to, color: '#10b981', dashed: drillHintLevel === 2 }];
      }
      return [];
    }
    if (!currentAnalysisMove) return [];
    const list = [];
    if (
      currentAnalysisMove.classification === 'inaccuracy' ||
      currentAnalysisMove.classification === 'mistake' ||
      currentAnalysisMove.classification === 'blunder'
    ) {
      const played = parseUciMove(currentAnalysisMove.move_uci);
      if (played) list.push({ from: played.from, to: played.to, color: '#ef4444' });
      const best = parseUciMove(currentAnalysisMove.best_move_uci);
      if (best) list.push({ from: best.from, to: best.to, color: '#10b981' });
    } else if (currentAnalysisMove.classification === 'brilliant' || currentAnalysisMove.classification === 'great') {
      const played = parseUciMove(currentAnalysisMove.move_uci);
      if (played) list.push({ from: played.from, to: played.to, color: '#06b6d4' });
    }
    return list;
  }, [currentDrill, drillHintLevel, currentAnalysisMove]);

  const drillHintSquare =
    currentDrill && drillHintLevel >= 1 ? currentDrill.best_move_uci?.slice(0, 2) : null;

  const bookInMove = moveIndex - 1 <= openingInfo.bookEndIndex && openingInfo.bookEndIndex >= 0;

  if (errorMsg && !gameData) {
    return (
      <div className="p-8 text-center space-y-3">
        <div className="text-rose-400 font-semibold">{errorMsg}</div>
        <button
          type="button"
          onClick={() => navigate('/games')}
          className="px-4 py-2 bg-slate-800 rounded-lg text-sm text-white hover:bg-slate-700"
        >
          ← Back to Games
        </button>
      </div>
    );
  }

  if (!gameData) {
    return <div className="p-8 text-slate-400">Loading game...</div>;
  }

  const cachedEvalCp = currentAnalysisMove
    ? currentAnalysisMove.eval_after
    : reviewMode && gameAnalysis.length > 0 && moveIndex === 0
    ? gameAnalysis[0].eval_before
    : undefined;
  const cachedMate = currentAnalysisMove ? currentAnalysisMove.mate_after : null;

  return (
    <div className="flex h-full min-h-0 w-full overflow-hidden">
      {/* Left: Queen Chat */}
      <div className="hidden lg:block w-72 xl:w-80 shrink-0 h-full min-h-0">
        <QueenChat
          key={gameId}
          fen={activeFen}
          pgn={timeline.sanMoves.slice(0, moveIndex).join(' ')}
          moveNumber={moveIndex}
          totalMoves={timeline.sanMoves.length}
        />
      </div>

      {/* Center: Scroll-safe board arena */}
      <div className="flex-1 min-w-0 min-h-0 overflow-y-auto flex flex-col items-center p-4 gap-3 bg-slate-950">
        <div className="text-center max-w-xl w-full">
          <h2 className="text-base sm:text-lg font-bold text-white truncate">
            {gameData.white_username}{' '}
            <span className="text-slate-500 font-normal">vs</span>{' '}
            {gameData.black_username}
          </h2>
          <div className="mt-1 flex items-center justify-center flex-wrap gap-2 text-xs">
            <span className="text-slate-400">
              {new Date(gameData.date_played).toLocaleDateString()}
            </span>
            {openingInfo.name && (
              <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-emerald-300 font-medium">
                {openingInfo.eco}: {openingInfo.name}
              </span>
            )}
            <span
              className={`px-2 py-0.5 rounded-full font-medium ${
                bookInMove
                  ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/50'
                  : 'bg-amber-950 text-amber-300 border border-amber-800/50'
              }`}
            >
              {bookInMove
                ? `📖 In Book (${plyToMoveLabel(moveIndex)})`
                : openingInfo.bookEndIndex >= 0
                ? `📕 Off Book (move ${plyToMoveLabel(openingInfo.bookEndIndex + 1)})`
                : '📕 Out of book'}
            </span>
          </div>

          {reviewMode && gameSummary && !currentDrill && (
            <div className="mt-2 p-2.5 rounded-lg bg-purple-950/40 border border-purple-800/50 text-xs text-purple-100 leading-relaxed">
              {gameSummary.queen_summary}
            </div>
          )}

          {currentDrill && (
            <div className="mt-2 p-3 rounded-lg bg-amber-950/50 border border-amber-600/60 text-xs text-amber-100 space-y-2">
              <div className="font-bold flex items-center justify-between">
                <span>
                  ⚡ Blunder Rewind {drillIdx + 1}/{drillQueue.length} — You played{' '}
                  <code className="text-rose-300">{currentDrill.move}</code> (-{currentDrill.win_loss.toFixed(1)}% Win%)
                </span>
                <span className="text-emerald-300">Redeemed: {drillRedeemed}</span>
              </div>
              <div>Find a better move for {currentDrill.is_white ? 'White' : 'Black'} on the board!</div>
              {drillFeedback && <div className="font-semibold text-white">{drillFeedback.replace(/\*\*/g, '')}</div>}
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDrillHintLevel((h) => Math.min(3, h + 1))}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-200 border border-amber-700/50"
                >
                  💡 Hint ({drillHintLevel}/3)
                </button>
                <button
                  type="button"
                  onClick={advanceDrill}
                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                >
                  {drillIdx + 1 >= drillQueue.length ? 'Finish Drill' : 'Next Mistake →'}
                </button>
                <button
                  type="button"
                  onClick={() => setDrillActive(false)}
                  className="px-2.5 py-1 rounded bg-slate-700 hover:bg-slate-600 text-slate-200"
                >
                  Exit
                </button>
              </div>
              {drillHintLevel >= 3 && (
                <div className="text-emerald-300 font-mono">
                  Solution: {currentDrill.best_move}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Board + EvalBar + Captured */}
        <div className="w-full flex items-center justify-center gap-1 max-w-[740px]">
          <EvalBar
            fen={activeFen}
            orientation={orientation}
            evalCp={cachedEvalCp}
            mateIn={cachedMate}
            hidden={Boolean(currentDrill)}
          />
          <CapturedPieces fen={activeFen} orientation={orientation} side="left" />
          <ChessBoard
            position={activeFen}
            orientation={orientation}
            onPieceDrop={currentDrill ? handleDrillDrop : undefined}
            lastMove={activeLastMove}
            checkSquare={activeCheckSq}
            arrows={boardArrows}
            showThreats={showThreats}
            hintSquare={drillHintSquare}
          />
          <CapturedPieces fen={activeFen} orientation={orientation} side="right" />
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button type="button" aria-label="First move" onClick={goStart} disabled={moveIndex === 0 || Boolean(currentDrill)} className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 rounded-md text-white font-bold text-sm">⏮</button>
          <button type="button" aria-label="Previous move" onClick={goBack} disabled={moveIndex === 0 || Boolean(currentDrill)} className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 rounded-md text-white font-bold text-sm">◀</button>
          <span className="text-xs font-mono text-slate-400 px-2">
            {moveIndex} / {timeline.sanMoves.length}
          </span>
          <button type="button" aria-label="Next move" onClick={goForward} disabled={moveIndex === timeline.sanMoves.length || Boolean(currentDrill)} className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 rounded-md text-white font-bold text-sm">▶</button>
          <button type="button" aria-label="Last move" onClick={goEnd} disabled={moveIndex === timeline.sanMoves.length || Boolean(currentDrill)} className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 rounded-md text-white font-bold text-sm">⏭</button>

          <button
            type="button"
            onClick={toggleFlip}
            title="Flip Board (F)"
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-md text-xs font-semibold text-slate-200 border border-slate-700"
          >
            ⇅ Flip (F)
          </button>
          <button
            type="button"
            onClick={toggleThreats}
            title="Threat X-Ray (T)"
            className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
              showThreats
                ? 'bg-amber-600 text-slate-950 border-amber-400'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
          >
            🎯 Threats (T)
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          {!reviewMode ? (
            <button
              type="button"
              onClick={() => startReview(false)}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-white font-bold text-sm transition-colors"
            >
              🎬 Analyze Game
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setReviewMode(false)}
                className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 rounded-lg text-white font-semibold text-xs"
              >
                Show Move List
              </button>
              <button
                type="button"
                onClick={() => startReview(true)}
                disabled={isAnalyzing}
                className="px-3 py-1.5 bg-indigo-900 hover:bg-indigo-800 rounded-lg text-indigo-200 font-semibold text-xs disabled:opacity-50"
              >
                ↻ Re-analyze
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => navigate('/games')}
            className="px-3 py-1.5 text-slate-400 hover:text-white text-xs"
          >
            ← Back to Games
          </button>
        </div>
        <div className="text-[11px] text-slate-500">
          Shortcuts: <kbd className="px-1 bg-slate-800 rounded">←/→</kbd> step · <kbd className="px-1 bg-slate-800 rounded">Space</kbd> play · <kbd className="px-1 bg-slate-800 rounded">F</kbd> flip · <kbd className="px-1 bg-slate-800 rounded">T</kbd> Threat X-Ray · Right-drag to draw arrows
        </div>
      </div>

      {/* Right: MoveList or GameReview */}
      <div className="w-80 xl:w-96 shrink-0 h-full min-h-0">
        {reviewMode ? (
          <GameReviewPanel
            analysis={gameAnalysis}
            summary={gameSummary}
            currentMoveIndex={moveIndex - 1}
            onMoveClick={(idx) => stepTo(idx + 1)}
            isPlaying={isPlaying}
            onPlayPause={togglePlay}
            isLoading={isAnalyzing}
            drillCount={drillCandidates.length}
            onStartDrill={startDrill}
            drillActive={drillActive}
          />
        ) : (
          <MoveList
            history={timeline.sanMoves.map((san, i) => ({ san, index: i }))}
            currentMoveIndex={moveIndex - 1}
            bookBreakIndex={openingInfo.bookEndIndex >= 0 ? openingInfo.bookEndIndex + 1 : -1}
            onJumpToMove={(idx) => stepTo(idx + 1)}
          />
        )}
      </div>
    </div>
  );
}
