import { useState, useEffect, useMemo, useRef } from 'react';
import { Chess } from 'chess.js';
import axios from 'axios';
import ChessBoard from '../components/ChessBoard';
import QueenChat from '../components/QueenChat';
import OpeningChat from '../components/OpeningChat';

export default function LessonMode() {
    // Opening selection state
    const [openings, setOpenings] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedOpening, setSelectedOpening] = useState(null);
    const [playAs, setPlayAs] = useState('black');

    // Lesson state
    const [lessonActive, setLessonActive] = useState(false);
    const [chess] = useState(new Chess());
    const [currentFen, setCurrentFen] = useState('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    const [movesPlayed, setMovesPlayed] = useState([]);
    const [moveIndex, setMoveIndex] = useState(0);
    const [fensHistory, setFensHistory] = useState(['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1']);
    const [commentary, setCommentary] = useState([]);
    const [continuations, setContinuations] = useState([]);
    const [lessonComplete, setLessonComplete] = useState(false);
    const [wrongMove, setWrongMove] = useState(false);
    const [loading, setLoading] = useState(false);

    const commentaryRef = useRef(null);

    // Load openings on mount
    useEffect(() => {
        axios.get('/api/lesson/openings')
            .then(res => setOpenings(res.data))
            .catch(err => console.error(err));
    }, []);

    // Sync FEN with moveIndex - same pattern as GameViewer
    useEffect(() => {
        if (fensHistory.length > 0 && moveIndex < fensHistory.length) {
            setCurrentFen(fensHistory[moveIndex]);
        }
    }, [moveIndex, fensHistory]);

    // Scroll commentary to bottom
    useEffect(() => {
        if (commentaryRef.current) {
            commentaryRef.current.scrollTop = commentaryRef.current.scrollHeight;
        }
    }, [commentary]);

    // Filter openings
    const filteredOpenings = useMemo(() => {
        let result = openings;
        if (searchQuery) {
            const q = searchQuery.toLowerCase();
            result = result.filter(o =>
                o.name.toLowerCase().includes(q) ||
                o.eco.toLowerCase().includes(q)
            );
        }
        return result.slice(0, 100);
    }, [openings, searchQuery]);

    // Start lesson
    const startLesson = async () => {
        if (!selectedOpening) return;

        chess.reset();
        const startFen = chess.fen();
        setCurrentFen(startFen);
        setFensHistory([startFen]);
        setMovesPlayed([]);
        setMoveIndex(0);
        setCommentary([]);
        setLessonComplete(false);
        setWrongMove(false);
        setLoading(true);

        try {
            const res = await axios.post('/api/lesson/start', {
                opening_eco: selectedOpening.eco,
                opening_name: selectedOpening.name,
                opening_moves: selectedOpening.moves,
                play_as: playAs
            });

            if (res.data.queen_move) {
                chess.move(res.data.queen_move);
                const newFen = chess.fen();
                setCurrentFen(newFen);
                setFensHistory(prev => [...prev, newFen]);
                setMovesPlayed(res.data.moves_played);
                setMoveIndex(1);
            }

            setCommentary([{ role: 'queen', text: res.data.commentary }]);

            const contRes = await axios.get(`/api/lesson/continuations?moves=${res.data.moves_played.join(',')}`);
            setContinuations(contRes.data);

            setLessonActive(true);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    // Handle user move
    const onDrop = async (sourceSquare, targetSquare) => {
        if (!lessonActive || lessonComplete || loading) return false;
        if (moveIndex !== fensHistory.length - 1) return false; // Must be at end to make moves

        const tempChess = new Chess(chess.fen());
        let move;
        try {
            move = tempChess.move({
                from: sourceSquare,
                to: targetSquare,
                promotion: 'q'
            });
        } catch {
            return false;
        }

        if (!move) return false;

        setLoading(true);
        setWrongMove(false);

        try {
            const res = await axios.post('/api/lesson/move', {
                moves_played: movesPlayed,
                user_move: move.san,
                opening_name: selectedOpening.name,
                move_number: movesPlayed.length + 1
            });

            if (!res.data.valid) {
                setWrongMove(true);
                setCommentary(prev => [...prev, { role: 'queen', text: res.data.commentary }]);
                setContinuations(res.data.continuations);
                return false;
            }

            // Correct move
            chess.move(move.san);
            let newFen = chess.fen();
            let newFens = [...fensHistory, newFen];

            setCommentary(prev => [...prev,
            { role: 'user', text: move.san },
            { role: 'queen', text: res.data.user_commentary }
            ]);

            if (res.data.queen_move) {
                chess.move(res.data.queen_move);
                newFen = chess.fen();
                newFens.push(newFen);
                setCommentary(prev => [...prev,
                { role: 'queen_move', text: res.data.queen_move },
                { role: 'queen', text: res.data.queen_commentary }
                ]);
            }

            setCurrentFen(newFen);
            setFensHistory(newFens);
            setMovesPlayed(res.data.moves_played);
            setMoveIndex(newFens.length - 1);
            setContinuations(res.data.continuations);

            if (res.data.lesson_complete) {
                setLessonComplete(true);
            }

            return true;
        } catch (err) {
            console.error(err);
            return false;
        } finally {
            setLoading(false);
        }
    };

    // Navigation functions - same pattern as GameViewer
    const goToStart = () => setMoveIndex(0);
    const goToEnd = () => setMoveIndex(fensHistory.length - 1);
    const goBack = () => setMoveIndex(prev => Math.max(0, prev - 1));
    const goForward = () => setMoveIndex(prev => Math.min(fensHistory.length - 1, prev + 1));

    const showOptions = () => {
        if (continuations.length > 0) {
            const options = continuations.map(c => c.move).join(', ');
            setCommentary(prev => [...prev, { role: 'hint', text: `Valid moves: ${options}` }]);
        }
    };

    const exitLesson = () => {
        setLessonActive(false);
        chess.reset();
        setCurrentFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
        setFensHistory(['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1']);
        setMoveIndex(0);
        setMovesPlayed([]);
        setCommentary([]);
    };

    const orientation = playAs === 'white' ? 'white' : 'black';

    return (
        <div className="flex h-full bg-slate-900">
            {/* Left: Chat Panel (Opening Chat before lesson, Queen Chat during lesson) */}
            <div className="w-80 h-full">
                {lessonActive ? (
                    <QueenChat
                        fen={currentFen}
                        pgn={movesPlayed.join(' ')}
                        moveNumber={moveIndex}
                        totalMoves={fensHistory.length - 1}
                    />
                ) : selectedOpening ? (
                    <OpeningChat
                        openingName={selectedOpening.name}
                        openingMoves={selectedOpening.pgn}
                    />
                ) : (
                    <div className="h-full bg-slate-800 border-r border-slate-700 flex flex-col items-center justify-center text-slate-500">
                        <div className="text-4xl mb-4">👑</div>
                        <p>Select an opening to chat</p>
                    </div>
                )}
            </div>

            {/* Center: Board with Navigation */}
            <div className="flex-1 flex flex-col items-center justify-center bg-slate-900 p-4">
                <div className="mb-4 text-center">
                    {selectedOpening ? (
                        <h3 className="text-lg font-bold text-white">{selectedOpening.name}</h3>
                    ) : (
                        <h3 className="text-lg text-slate-500">Select an opening to begin</h3>
                    )}
                    {lessonActive && (
                        <div className="text-sm text-slate-400 mt-1">
                            Move {moveIndex} of {fensHistory.length - 1} • Playing as {playAs}
                        </div>
                    )}
                </div>

                <div className="relative">
                    <ChessBoard
                        position={currentFen}
                        orientation={orientation}
                        onPieceDrop={lessonActive && moveIndex === fensHistory.length - 1 && !loading ? onDrop : undefined}
                    />

                    {/* Loading overlay */}
                    {loading && (
                        <div className="absolute inset-0 bg-slate-900/70 flex flex-col items-center justify-center rounded">
                            <div className="w-10 h-10 border-4 border-purple-400 border-t-transparent rounded-full animate-spin mb-3"></div>
                            <span className="text-purple-300 text-sm">Processing...</span>
                        </div>
                    )}
                </div>

                {/* Move counter */}
                {lessonActive && (
                    <div className="text-slate-400 text-sm mt-2">
                        Move {moveIndex} of {fensHistory.length - 1}
                    </div>
                )}

                {/* Navigation Buttons - Same as GameViewer */}
                {lessonActive && (
                    <div className="flex gap-2 mt-4">
                        <button onClick={goToStart} className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded text-white font-bold" disabled={moveIndex === 0}>⏮</button>
                        <button onClick={goBack} className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded text-white font-bold" disabled={moveIndex === 0}>◀</button>
                        <button onClick={goForward} className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded text-white font-bold" disabled={moveIndex === fensHistory.length - 1}>▶</button>
                        <button onClick={goToEnd} className="px-4 py-2 bg-slate-700 hover:bg-slate-600 rounded text-white font-bold" disabled={moveIndex === fensHistory.length - 1}>⏭</button>
                    </div>
                )}

                {/* Wrong move feedback */}
                {wrongMove && (
                    <div className="mt-4 p-3 bg-amber-900/50 rounded text-amber-200 text-center flex gap-2">
                        <button onClick={() => setWrongMove(false)} className="px-3 py-1 bg-slate-600 rounded text-sm">Try Again</button>
                        <button onClick={showOptions} className="px-3 py-1 bg-amber-700 rounded text-sm">Show Options</button>
                    </div>
                )}

                {/* Exit Lesson button */}
                {lessonActive && (
                    <button onClick={exitLesson} className="mt-4 text-slate-500 hover:text-slate-300 text-sm">
                        ← Exit Lesson
                    </button>
                )}
            </div>

            {/* Right: Opening Selector OR Lesson Notes */}
            <div className="w-80 h-full bg-slate-800 border-l border-slate-700 flex flex-col">
                {lessonActive ? (
                    /* Lesson Notes during lesson */
                    <>
                        <div className="p-3 bg-gradient-to-r from-purple-900 to-slate-900 border-b border-slate-700">
                            <h3 className="text-lg font-bold text-purple-300">📖 Lesson Notes</h3>
                        </div>
                        <div ref={commentaryRef} className="flex-1 overflow-y-auto p-4 space-y-3">
                            {commentary.map((msg, idx) => (
                                <div
                                    key={idx}
                                    className={`p-3 rounded text-sm ${msg.role === 'queen' ? 'bg-purple-900/50 text-purple-200' :
                                        msg.role === 'user' ? 'bg-slate-700 text-white font-mono' :
                                            msg.role === 'queen_move' ? 'bg-slate-600 text-slate-200 font-mono' :
                                                msg.role === 'hint' ? 'bg-amber-900/50 text-amber-200 text-xs' :
                                                    'bg-slate-700 text-slate-200'
                                        }`}
                                >
                                    {msg.text}
                                </div>
                            ))}
                            {lessonComplete && (
                                <div className="p-4 bg-emerald-900/50 rounded text-emerald-200 text-center">
                                    🎉 Lesson Complete!
                                </div>
                            )}
                        </div>
                    </>
                ) : (
                    /* Opening Selector before lesson */
                    <>
                        <div className="p-4 bg-gradient-to-r from-purple-900 to-slate-900 border-b border-slate-700">
                            <h2 className="text-xl font-bold text-purple-300">👑 Queen's Lesson</h2>
                            <p className="text-sm text-slate-400">Learn openings interactively</p>
                        </div>

                        <div className="flex-1 overflow-y-auto p-4">
                            <input
                                type="text"
                                placeholder="Type to search openings..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full p-2 mb-3 bg-slate-900 border border-slate-600 rounded text-white placeholder-slate-500"
                            />

                            <div className="space-y-2 mb-4 max-h-64 overflow-y-auto">
                                {filteredOpenings.map((op, idx) => (
                                    <div
                                        key={idx}
                                        onClick={() => setSelectedOpening(op)}
                                        className={`p-2 rounded cursor-pointer transition-colors ${selectedOpening?.eco === op.eco && selectedOpening?.name === op.name
                                            ? 'bg-purple-700 border border-purple-500'
                                            : 'bg-slate-700 hover:bg-slate-600'
                                            }`}
                                    >
                                        <div className="font-bold text-sm text-white">{op.name}</div>
                                        <div className="text-xs text-slate-400 truncate">{op.pgn}</div>
                                    </div>
                                ))}
                            </div>

                            {selectedOpening && (
                                <>
                                    <div className="mb-4">
                                        <label className="text-sm text-slate-400 block mb-2">Play as:</label>
                                        <div className="flex gap-2">
                                            <button
                                                onClick={() => setPlayAs('white')}
                                                className={`flex-1 py-2 rounded ${playAs === 'white' ? 'bg-white text-black' : 'bg-slate-700 text-white'
                                                    }`}
                                            >
                                                ♔ White
                                            </button>
                                            <button
                                                onClick={() => setPlayAs('black')}
                                                className={`flex-1 py-2 rounded ${playAs === 'black' ? 'bg-slate-900 text-white border border-white' : 'bg-slate-700 text-white'
                                                    }`}
                                            >
                                                ♚ Black
                                            </button>
                                        </div>
                                    </div>

                                    <button
                                        onClick={startLesson}
                                        disabled={loading}
                                        className="w-full py-3 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded transition-colors"
                                    >
                                        {loading ? 'Starting...' : 'Start Lesson'}
                                    </button>
                                </>
                            )}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
