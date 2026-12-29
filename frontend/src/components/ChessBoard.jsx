import { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import {
  PIECE_FULL_NAMES,
  STARTING_FEN,
  computeThreatXRay,
} from '../utils/chessFormat';

const PIECE_IMAGES = {
  K: '/pieces/wK.svg',
  Q: '/pieces/wQ.svg',
  R: '/pieces/wR.svg',
  B: '/pieces/wB.svg',
  N: '/pieces/wN.svg',
  P: '/pieces/wP.svg',
  k: '/pieces/bK.svg',
  q: '/pieces/bQ.svg',
  r: '/pieces/bR.svg',
  b: '/pieces/bB.svg',
  n: '/pieces/bN.svg',
  p: '/pieces/bP.svg',
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function parseFenMatrix(fen) {
  const safe = !fen || fen === 'start' ? STARTING_FEN : fen;
  const rows = safe.split(' ')[0].split('/');
  const board = [];
  for (const row of rows) {
    const line = [];
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') {
        for (let i = 0; i < Number(ch); i++) line.push(null);
      } else {
        line.push(ch);
      }
    }
    board.push(line);
  }
  return board;
}

function displayToCoords(displayRow, displayCol, orientation) {
  const actualRow = orientation === 'black' ? 7 - displayRow : displayRow;
  const actualCol = orientation === 'black' ? 7 - displayCol : displayCol;
  return {
    actualRow,
    actualCol,
    square: `${FILES[actualCol]}${8 - actualRow}`,
  };
}

function squareCenter(sq, orientation) {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankIdx = 8 - Number(sq[1]);
  if (fileIdx < 0 || rankIdx < 0 || rankIdx > 7) return null;
  const dispCol = orientation === 'black' ? 7 - fileIdx : fileIdx;
  const dispRow = orientation === 'black' ? 7 - rankIdx : rankIdx;
  return { x: dispCol * 100 + 50, y: dispRow * 100 + 50 };
}

function buildArrowGeometry(from, to, orientation) {
  const p1 = squareCenter(from, orientation);
  const p2 = squareCenter(to, orientation);
  if (!p1 || !p2) return null;
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 10) return null;
  const ux = dx / len;
  const uy = dy / len;
  return {
    x1: p1.x + ux * 16,
    y1: p1.y + uy * 16,
    x2: p2.x - ux * 20,
    y2: p2.y - uy * 20,
  };
}

export default function ChessBoard(props) {
  const safeFen = !props.position || props.position === 'start' ? STARTING_FEN : props.position;
  const orientation = props.orientation || 'white';
  return (
    <ChessBoardInner
      key={`${safeFen}|${orientation}`}
      {...props}
      safeFen={safeFen}
      orientation={orientation}
    />
  );
}

function ChessBoardInner({
  safeFen,
  orientation = 'white',
  onPieceDrop,
  lastMove = null,
  checkSquare = null,
  arrows = [],
  showThreats = false,
  hintSquare = null,
  className = '',
}) {
  const [dragFrom, setDragFrom] = useState(null);
  const [selectedSquare, setSelectedSquare] = useState(null);
  const [userMarks, setUserMarks] = useState({});
  const [userArrows, setUserArrows] = useState([]);
  const [rightDragFrom, setRightDragFrom] = useState(null);
  const [pendingPromo, setPendingPromo] = useState(null);

  const board = useMemo(() => parseFenMatrix(safeFen), [safeFen]);
  const turnColor = useMemo(() => safeFen.split(' ')[1] || 'w', [safeFen]);

  const legalTargets = useMemo(() => {
    if (!selectedSquare || !onPieceDrop) return new Map();
    const map = new Map();
    try {
      const c = new Chess(safeFen);
      const moves = c.moves({ square: selectedSquare, verbose: true });
      for (const m of moves) {
        map.set(m.to, { capture: Boolean(m.captured), promotion: Boolean(m.promotion) });
      }
    } catch {
      return map;
    }
    return map;
  }, [selectedSquare, safeFen, onPieceDrop]);

  const threats = useMemo(() => (showThreats ? computeThreatXRay(safeFen) : []), [showThreats, safeFen]);
  const threatMap = useMemo(() => {
    const m = new Map();
    for (const t of threats) m.set(t.square, t);
    return m;
  }, [threats]);

  const displayBoard =
    orientation === 'black' ? [...board].reverse().map((r) => [...r].reverse()) : board;
  const fileLabels = orientation === 'white' ? FILES : [...FILES].reverse();
  const rankLabels =
    orientation === 'white'
      ? ['8', '7', '6', '5', '4', '3', '2', '1']
      : ['1', '2', '3', '4', '5', '6', '7', '8'];

  const attemptMove = (from, to) => {
    if (!onPieceDrop || from === to) return;
    try {
      const c = new Chess(safeFen);
      const piece = c.get(from);
      const isPawnPromo =
        piece &&
        piece.type === 'p' &&
        ((piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1'));
      if (isPawnPromo) {
        const promoLegal = c.moves({ square: from, verbose: true }).some((m) => m.to === to && m.promotion);
        if (promoLegal) {
          setPendingPromo({ from, to, color: piece.color });
          return;
        }
      }
    } catch {
      // Let parent validate
    }
    onPieceDrop(from, to, undefined);
  };

  const handleSquareClick = (displayRow, displayCol, piece) => {
    if (!onPieceDrop) return;
    const { square } = displayToCoords(displayRow, displayCol, orientation);
    const pieceColor = piece ? (piece === piece.toUpperCase() ? 'w' : 'b') : null;

    if (selectedSquare) {
      if (selectedSquare === square) {
        setSelectedSquare(null);
      } else if (pieceColor === turnColor && !legalTargets.has(square)) {
        // Seamless re-selection of another friendly piece!
        setSelectedSquare(square);
      } else {
        attemptMove(selectedSquare, square);
        setSelectedSquare(null);
      }
    } else if (piece) {
      setSelectedSquare(square);
    }
  };

  const handleDragStart = (e, displayRow, displayCol, piece) => {
    if (!onPieceDrop || !piece) return;
    const { square } = displayToCoords(displayRow, displayCol, orientation);
    setDragFrom(square);
    setSelectedSquare(square);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDrop = (e, displayRow, displayCol) => {
    e.preventDefault();
    if (!onPieceDrop || !dragFrom) return;
    const { square } = displayToCoords(displayRow, displayCol, orientation);
    attemptMove(dragFrom, square);
    setDragFrom(null);
    setSelectedSquare(null);
  };

  const handleMouseDown = (e, displayRow, displayCol) => {
    if (e.button === 2) {
      const { square } = displayToCoords(displayRow, displayCol, orientation);
      setRightDragFrom(square);
    }
  };

  const handleMouseUp = (e, displayRow, displayCol) => {
    if (e.button !== 2 || !rightDragFrom) return;
    const { square } = displayToCoords(displayRow, displayCol, orientation);
    if (square === rightDragFrom) {
      setUserMarks((prev) => ({ ...prev, [square]: !prev[square] }));
    } else {
      setUserArrows((prev) => {
        const exists = prev.find((a) => a.from === rightDragFrom && a.to === square);
        if (exists) return prev.filter((a) => !(a.from === rightDragFrom && a.to === square));
        return [...prev, { from: rightDragFrom, to: square, color: '#f59e0b', dashed: false }];
      });
    }
    setRightDragFrom(null);
  };

  const allArrows = [...arrows, ...userArrows];

  return (
    <div
      className={`relative select-none w-full max-w-[min(520px,62vh)] ${className}`}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="relative aspect-square w-full border-2 border-slate-700 rounded-lg shadow-2xl overflow-hidden bg-slate-800">
        <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
          {displayBoard.map((row, rowIdx) =>
            row.map((piece, colIdx) => {
              const isLight = (rowIdx + colIdx) % 2 === 0;
              const { square } = displayToCoords(rowIdx, colIdx, orientation);
              const isSelected = selectedSquare === square;
              const isLast = lastMove && (lastMove.from === square || lastMove.to === square);
              const isCheck = checkSquare === square;
              const isHint = hintSquare === square;
              const legal = legalTargets.get(square);
              const threat = threatMap.get(square);
              const isMarked = Boolean(userMarks[square]);

              let bgColor = isLight ? '#ebecd0' : '#739552';
              if (isLast) bgColor = isLight ? '#f5f682' : '#baca44';
              if (isMarked) bgColor = isLight ? '#f8c39b' : '#d67e4f';

              return (
                <button
                  key={square}
                  type="button"
                  aria-label={`${square}${piece ? ` ${PIECE_FULL_NAMES[piece] || piece}` : ''}`}
                  data-square={square}
                  className={`relative w-full h-full flex items-center justify-center p-0 border-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400 ${
                    onPieceDrop ? 'cursor-pointer' : 'cursor-default'
                  } ${isSelected ? 'ring-4 ring-amber-400 ring-inset z-10' : ''} ${
                    isHint ? 'ring-4 ring-emerald-400 ring-inset animate-pulse z-10' : ''
                  }`}
                  style={{ backgroundColor: bgColor }}
                  onClick={() => handleSquareClick(rowIdx, colIdx, piece)}
                  onMouseDown={(e) => handleMouseDown(e, rowIdx, colIdx)}
                  onMouseUp={(e) => handleMouseUp(e, rowIdx, colIdx)}
                  onDragOver={(e) => {
                    if (onPieceDrop) e.preventDefault();
                  }}
                  onDrop={(e) => handleDrop(e, rowIdx, colIdx)}
                >
                  {/* Check radial red glow */}
                  {isCheck && (
                    <span
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background:
                          'radial-gradient(circle, rgba(239,68,68,0.9) 0%, rgba(220,38,38,0.45) 55%, transparent 80%)',
                      }}
                    />
                  )}

                  {/* Threat X-Ray badge */}
                  {threat && (
                    <span
                      className={`absolute inset-0.5 rounded-sm pointer-events-none border-[3px] ${
                        threat.kind === 'hanging'
                          ? 'border-amber-400 bg-amber-400/20'
                          : 'border-rose-500 bg-rose-500/20'
                      }`}
                    />
                  )}

                  {/* Embedded edge coordinates */}
                  {colIdx === 0 && (
                    <span
                      className={`absolute top-0.5 left-1 text-[10px] font-bold leading-none pointer-events-none ${
                        isLight ? 'text-[#739552]' : 'text-[#ebecd0]'
                      }`}
                    >
                      {rankLabels[rowIdx]}
                    </span>
                  )}
                  {rowIdx === 7 && (
                    <span
                      className={`absolute bottom-0.5 right-1 text-[10px] font-bold leading-none pointer-events-none ${
                        isLight ? 'text-[#739552]' : 'text-[#ebecd0]'
                      }`}
                    >
                      {fileLabels[colIdx]}
                    </span>
                  )}

                  {/* Legal move indicator */}
                  {legal && !legal.capture && (
                    <span className="w-[28%] h-[28%] rounded-full bg-slate-900/25 pointer-events-none z-10" />
                  )}
                  {legal && legal.capture && (
                    <span className="absolute inset-1 rounded-full border-[5px] border-slate-900/30 pointer-events-none z-10" />
                  )}

                  {piece && (
                    <img
                      src={PIECE_IMAGES[piece]}
                      alt={PIECE_FULL_NAMES[piece] || piece}
                      className={`w-[86%] h-[86%] relative z-20 ${
                        onPieceDrop ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
                      }`}
                      draggable={Boolean(onPieceDrop)}
                      onDragStart={(e) => handleDragStart(e, rowIdx, colIdx, piece)}
                      onDragEnd={() => setDragFrom(null)}
                    />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* SVG Tactical Overlay Arrows */}
        {allArrows.length > 0 && (
          <svg
            viewBox="0 0 800 800"
            className="absolute inset-0 w-full h-full pointer-events-none z-30"
            aria-hidden="true"
          >
            <defs>
              <marker id="arrow-green" markerWidth="4" markerHeight="4" refX="2.5" refY="2" orient="auto">
                <path d="M0,0 L4,2 L0,4 Z" fill="#10b981" />
              </marker>
              <marker id="arrow-red" markerWidth="4" markerHeight="4" refX="2.5" refY="2" orient="auto">
                <path d="M0,0 L4,2 L0,4 Z" fill="#ef4444" />
              </marker>
              <marker id="arrow-amber" markerWidth="4" markerHeight="4" refX="2.5" refY="2" orient="auto">
                <path d="M0,0 L4,2 L0,4 Z" fill="#f59e0b" />
              </marker>
              <marker id="arrow-cyan" markerWidth="4" markerHeight="4" refX="2.5" refY="2" orient="auto">
                <path d="M0,0 L4,2 L0,4 Z" fill="#06b6d4" />
              </marker>
            </defs>
            {allArrows.map((arrow, i) => {
              const geom = buildArrowGeometry(arrow.from, arrow.to, orientation);
              if (!geom) return null;
              const color = arrow.color || '#10b981';
              const marker =
                color === '#ef4444'
                  ? 'url(#arrow-red)'
                  : color === '#f59e0b'
                  ? 'url(#arrow-amber)'
                  : color === '#06b6d4'
                  ? 'url(#arrow-cyan)'
                  : 'url(#arrow-green)';
              return (
                <line
                  key={`${arrow.from}-${arrow.to}-${i}`}
                  x1={geom.x1}
                  y1={geom.y1}
                  x2={geom.x2}
                  y2={geom.y2}
                  stroke={color}
                  strokeWidth="16"
                  strokeOpacity="0.82"
                  strokeLinecap="round"
                  strokeDasharray={arrow.dashed ? '20 16' : undefined}
                  markerEnd={marker}
                />
              );
            })}
          </svg>
        )}

        {/* Promotion picker modal */}
        {pendingPromo && (
          <div className="absolute inset-0 bg-slate-950/75 flex items-center justify-center z-40">
            <div className="bg-slate-900 border border-slate-600 rounded-xl p-4 shadow-2xl">
              <div className="text-xs font-semibold text-slate-300 text-center mb-3">
                Promote pawn to:
              </div>
              <div className="flex gap-2">
                {['q', 'r', 'b', 'n'].map((pt) => {
                  const key = pendingPromo.color === 'w' ? pt.toUpperCase() : pt;
                  return (
                    <button
                      key={pt}
                      type="button"
                      onClick={() => {
                        onPieceDrop(pendingPromo.from, pendingPromo.to, pt);
                        setPendingPromo(null);
                      }}
                      className="w-12 h-12 rounded-lg bg-slate-800 hover:bg-emerald-700 flex items-center justify-center transition-colors"
                      aria-label={`Promote to ${PIECE_FULL_NAMES[key]}`}
                    >
                      <img src={PIECE_IMAGES[key]} alt={pt} className="w-10 h-10" />
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setPendingPromo(null)}
                className="w-full mt-3 text-xs text-slate-400 hover:text-white"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
