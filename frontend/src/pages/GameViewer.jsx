import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Chess } from 'chess.js';
import axios from 'axios';
import ChessBoard from '../components/ChessBoard';
import MoveList from '../components/MoveList';
import QueenChat from '../components/QueenChat';
import EvalBar from '../components/EvalBar';
import CapturedPieces from '../components/CapturedPieces';
import GameReviewPanel from '../components/GameReviewPanel';

export default function GameViewer() {
    const { gameId } = useParams();
    const navigate = useNavigate();
    const [gameData, setGameData] = useState(null);
    const [moveIndex, setMoveIndex] = useState(0);
    const [history, setHistory] = useState([]);
    const [currentFen, setCurrentFen] = useState("start");
    const [openingInfo, setOpeningInfo] = useState({ bookEndIndex: -1, eco: null, name: null });

    // Review mode state
    const [reviewMode, setReviewMode] = useState(false);
    const [gameAnalysis, setGameAnalysis] = useState([]);
    const [gameSummary, setGameSummary] = useState(null);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [isPlaying, setIsPlaying] = useState(false);
    const playIntervalRef = useRef(null);

    // Fetch game data
    useEffect(() => {
        if (!gameId) return;
        axios.get(`/api/game/${gameId}`)
            .then(res => {
                setGameData(res.data);
                const chess = new Chess();
                chess.loadPgn(res.data.pgn_text);
                const moves = chess.history();
                setHistory(moves);
                setMoveIndex(moves.length);

                const endChess = new Chess();
                endChess.loadPgn(res.data.pgn_text);
                setCurrentFen(endChess.fen());

                findOpening(moves);
            })
            .catch(err => console.error(err));
    }, [gameId]);

    const findOpening = async (moves) => {
        try {
            const res = await axios.post('/api/analyze/opening/eco', moves);
            setOpeningInfo({ bookEndIndex: res.data.book_end_index, eco: res.data.eco, name: res.data.name });
        } catch (err) { }
    };

    useEffect(() => {
        if (history.length === 0) return;
        const chess = new Chess();
        for (let i = 0; i < moveIndex; i++) {
            if (history[i]) chess.move(history[i]);
        }
        setCurrentFen(chess.fen());
    }, [history, moveIndex]);

    // Auto-play logic
    useEffect(() => {
        if (isPlaying && reviewMode) {
            playIntervalRef.current = setInterval(() => {
                setMoveIndex(prev => {
                    if (prev >= history.length) {
                        setIsPlaying(false);
                        return prev;
                    }
                    return prev + 1;
                });
            }, 2000); // 2 seconds per move
        } else {
            if (playIntervalRef.current) {
                clearInterval(playIntervalRef.current);
            }
        }
        return () => clearInterval(playIntervalRef.current);
    }, [isPlaying, reviewMode, history.length]);

    // Analyze game for review
    const startReview = async () => {
        if (!gameData) return;

        setReviewMode(true);
        setIsAnalyzing(true);
        setMoveIndex(0);
        setGameSummary(null);

        try {
            const res = await axios.post('/api/review/analyze-game', {
                pgn_text: gameData.pgn_text,
                white_name: gameData.white_username,
                black_name: gameData.black_username,
                depth: 12
            });
            setGameAnalysis(res.data.moves);
            setGameSummary(res.data.summary);
        } catch (err) {
            console.error("Analysis failed:", err);
        } finally {
            setIsAnalyzing(false);
        }
    };

    const bookStatus = useMemo(() => {
        const { bookEndIndex, eco, name } = openingInfo;
        if (bookEndIndex < 0) return { inBook: false, displayMove: 0, eco: null, name: null };
        const inBook = moveIndex <= bookEndIndex;
        return { inBook, displayMove: inBook ? moveIndex : bookEndIndex + 1, eco, name };
    }, [openingInfo, moveIndex]);

    const goToStart = () => setMoveIndex(0);
    const goToEnd = () => setMoveIndex(history.length);
    const goBack = () => setMoveIndex(prev => Math.max(0, prev - 1));
    const goForward = () => setMoveIndex(prev => Math.min(history.length, prev + 1));
    const jumpToMove = (idx) => setMoveIndex(idx + 1);
    const jumpToMoveIndex = (idx) => setMoveIndex(idx + 1);

    if (!gameData) {
        return <div className="p-8 text-slate-400">Loading game...</div>;
    }

    const orientation = gameData.black_username?.toLowerCase() === 'ablevens76' ? 'black' : 'white';

    const formatBookMove = (halfMoves) => {
        if (halfMoves === 0) return "start";
        const fullMove = Math.ceil(halfMoves / 2);
        const isBlackMove = halfMoves % 2 === 0;
        return isBlackMove ? `${fullMove}...` : `${fullMove}`;
    };

    return (
        <div className="flex h-full">
            {/* Left: Queen Chat */}
            <div className="w-80 h-full">
                <QueenChat
                    fen={currentFen}
                    pgn={gameData.pgn_text}
                    moveNumber={moveIndex}
                    totalMoves={history.length}
                />
            </div>

            {/* Center: Board */}
            <div className="flex-1 flex flex-col items-center justify-center bg-slate-900 p-4">
                <div className="mb-4 text-center">
                    <h2 className="text-xl font-bold text-white">
                        {gameData.white_username} ({gameData.white_result}) vs {gameData.black_username} ({gameData.black_result})
                    </h2>
                    <div className="text-slate-400 text-sm">{new Date(gameData.date_played).toLocaleDateString()}</div>

                    {/* Estimated Ratings (shown in review mode) */}
                    {reviewMode && gameSummary && (
                        <div className="mt-3 flex items-center justify-center gap-8">
                            <div className="text-center">
                                <div className="text-xs text-slate-500 uppercase">White played like</div>
                                <div className="text-2xl font-bold text-white bg-slate-800 px-4 py-1 rounded-lg">
                                    ~{gameSummary.white_rating}
                                </div>
                            </div>
                            <div className="text-center">
                                <div className="text-xs text-slate-500 uppercase">Black played like</div>
                                <div className="text-2xl font-bold text-slate-300 bg-slate-800 px-4 py-1 rounded-lg border border-slate-600">
                                    ~{gameSummary.black_rating}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Queen's Game Summary (shown in review mode) */}
                    {reviewMode && gameSummary && (
                        <div className="mt-3 max-w-lg mx-auto p-3 bg-purple-900/30 rounded-lg border border-purple-800">
                            <div className="text-sm text-purple-200">{gameSummary.queen_summary}</div>
                        </div>
                    )}

                    {/* Opening Info */}
                    <div className="mt-2 flex items-center justify-center gap-2 flex-wrap">
                        {bookStatus.name && (
                            <span className="text-emerald-400 font-semibold px-3 py-1 bg-slate-800 rounded-full">
                                {bookStatus.eco}: {bookStatus.name}
                            </span>
                        )}
                        <span className={`px-3 py-1 rounded-full text-sm font-medium ${bookStatus.inBook ? 'bg-emerald-900 text-emerald-300' : 'bg-amber-900 text-amber-300'
                            }`}>
                            {bookStatus.inBook
                                ? `📖 In Book (move ${formatBookMove(moveIndex)})`
                                : openingInfo.bookEndIndex >= 0
                                    ? `📕 Off Book (left at move ${formatBookMove(openingInfo.bookEndIndex + 1)})`
                                    : `📕 No book match`
                            }
                        </span>
                    </div>
                </div>

                {/* Board + Eval Bar + Captured Pieces */}
                <div className="flex items-center">
                    <EvalBar fen={currentFen} orientation={orientation} />
                    <CapturedPieces fen={currentFen} orientation={orientation} side="left" />
                    <ChessBoard position={currentFen} orientation={orientation} />
                    <CapturedPieces fen={currentFen} orientation={orientation} side="right" />
                </div>

                <div className="text-slate-400 text-sm mt-2">
                    Move {moveIndex} of {history.length}
                </div>

                <div className="flex gap-2 mt-4">
                    <button onClick={goToStart} className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded text-white font-bold" disabled={moveIndex === 0}>⏮</button>
                    <button onClick={goBack} className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded text-white font-bold" disabled={moveIndex === 0}>◀</button>
                    <button onClick={goForward} className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded text-white font-bold" disabled={moveIndex === history.length}>▶</button>
                    <button onClick={goToEnd} className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded text-white font-bold" disabled={moveIndex === history.length}>⏭</button>
                </div>

                {/* Review Mode Toggle */}
                <div className="flex gap-2 mt-4">
                    {!reviewMode ? (
                        <button
                            onClick={startReview}
                            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded text-white font-bold transition-colors"
                        >
                            🎬 Analyze Game
                        </button>
                    ) : isAnalyzing ? (
                        <div className="flex items-center gap-3 px-4 py-2 bg-indigo-900 rounded text-indigo-200">
                            <div className="w-5 h-5 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin"></div>
                            <span>Analyzing with Stockfish...</span>
                        </div>
                    ) : (
                        <button
                            onClick={() => { setReviewMode(false); setIsPlaying(false); setGameSummary(null); }}
                            className="px-4 py-2 bg-slate-600 hover:bg-slate-500 rounded text-white font-bold transition-colors"
                        >
                            Exit Review
                        </button>
                    )}
                </div>

                <button onClick={() => navigate('/games')} className="mt-4 text-slate-500 hover:text-slate-300 text-sm">
                    ← Back to Games
                </button>
            </div>

            {/* Right: Move List or Game Review */}
            <div className="w-96 h-full">
                {reviewMode ? (
                    <GameReviewPanel
                        analysis={gameAnalysis}
                        currentMoveIndex={moveIndex - 1}
                        onMoveClick={jumpToMoveIndex}
                        isPlaying={isPlaying}
                        onPlayPause={() => setIsPlaying(!isPlaying)}
                        isLoading={isAnalyzing}
                    />
                ) : (
                    <MoveList
                        history={history.map((san, i) => ({ san, index: i }))}
                        currentMoveIndex={moveIndex - 1}
                        bookBreakIndex={openingInfo.bookEndIndex >= 0 ? openingInfo.bookEndIndex + 1 : -1}
                        onJumpToMove={jumpToMove}
                    />
                )}
            </div>
        </div>
    );
}
