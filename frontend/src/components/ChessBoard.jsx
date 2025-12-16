import { useMemo, useState, useRef } from 'react';

// Map FEN piece characters to SVG filenames (Lichess Cburnett style)
const PIECE_IMAGES = {
    'K': '/pieces/wK.svg',
    'Q': '/pieces/wQ.svg',
    'R': '/pieces/wR.svg',
    'B': '/pieces/wB.svg',
    'N': '/pieces/wN.svg',
    'P': '/pieces/wP.svg',
    'k': '/pieces/bK.svg',
    'q': '/pieces/bQ.svg',
    'r': '/pieces/bR.svg',
    'b': '/pieces/bB.svg',
    'n': '/pieces/bN.svg',
    'p': '/pieces/bP.svg',
};

// Parse FEN to get piece positions
function parseFen(fen) {
    const board = [];
    const rows = fen.split(' ')[0].split('/');

    for (const row of rows) {
        const boardRow = [];
        for (const char of row) {
            if (char >= '1' && char <= '8') {
                for (let i = 0; i < parseInt(char); i++) {
                    boardRow.push(null);
                }
            } else {
                boardRow.push(char);
            }
        }
        board.push(boardRow);
    }
    return board;
}

// Convert row/col to algebraic notation
function toSquare(row, col, orientation) {
    const files = 'abcdefgh';
    if (orientation === 'black') {
        return files[7 - col] + (row + 1);
    }
    return files[col] + (8 - row);
}

export default function ChessBoard({ position, orientation = 'white', onPieceDrop }) {
    const [dragFrom, setDragFrom] = useState(null);
    const [selectedSquare, setSelectedSquare] = useState(null);
    const boardRef = useRef(null);

    const board = useMemo(() => {
        if (!position || position === 'start') {
            return parseFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
        }
        return parseFen(position);
    }, [position]);

    // Flip board for black orientation
    const displayBoard = orientation === 'black'
        ? [...board].reverse().map(row => [...row].reverse())
        : board;

    const files = orientation === 'white' ? ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] : ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'];
    const ranks = orientation === 'white' ? ['8', '7', '6', '5', '4', '3', '2', '1'] : ['1', '2', '3', '4', '5', '6', '7', '8'];

    const handleSquareClick = (displayRow, displayCol, piece) => {
        if (!onPieceDrop) return;

        // Convert display coordinates back to actual board coordinates
        let actualRow = displayRow;
        let actualCol = displayCol;
        if (orientation === 'black') {
            actualRow = 7 - displayRow;
            actualCol = 7 - displayCol;
        }

        const square = toSquare(actualRow, actualCol, 'white');

        if (selectedSquare) {
            // Second click - try to move
            if (selectedSquare !== square) {
                onPieceDrop(selectedSquare, square);
            }
            setSelectedSquare(null);
        } else if (piece) {
            // First click - select piece
            setSelectedSquare(square);
        }
    };

    const handleDragStart = (e, displayRow, displayCol, piece) => {
        if (!onPieceDrop || !piece) return;

        let actualRow = displayRow;
        let actualCol = displayCol;
        if (orientation === 'black') {
            actualRow = 7 - displayRow;
            actualCol = 7 - displayCol;
        }

        const square = toSquare(actualRow, actualCol, 'white');
        setDragFrom(square);
        e.dataTransfer.effectAllowed = 'move';
    };

    const handleDragOver = (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
    };

    const handleDrop = (e, displayRow, displayCol) => {
        e.preventDefault();
        if (!onPieceDrop || !dragFrom) return;

        let actualRow = displayRow;
        let actualCol = displayCol;
        if (orientation === 'black') {
            actualRow = 7 - displayRow;
            actualCol = 7 - displayCol;
        }

        const targetSquare = toSquare(actualRow, actualCol, 'white');

        if (dragFrom !== targetSquare) {
            onPieceDrop(dragFrom, targetSquare);
        }

        setDragFrom(null);
    };

    const handleDragEnd = () => {
        setDragFrom(null);
    };

    return (
        <div className="flex">
            {/* Rank labels */}
            <div className="flex flex-col justify-around pr-1">
                {ranks.map(r => (
                    <div key={r} className="h-14 flex items-center text-slate-500 text-sm font-medium">{r}</div>
                ))}
            </div>

            <div className="flex flex-col">
                {/* Board */}
                <div ref={boardRef} className="border-2 border-slate-600 rounded shadow-2xl overflow-hidden">
                    {displayBoard.map((row, rowIdx) => (
                        <div key={rowIdx} className="flex">
                            {row.map((piece, colIdx) => {
                                const isLight = (rowIdx + colIdx) % 2 === 0;
                                const bgColor = isLight ? '#eeeed2' : '#769656';

                                // Highlight selected square
                                let actualRow = rowIdx;
                                let actualCol = colIdx;
                                if (orientation === 'black') {
                                    actualRow = 7 - rowIdx;
                                    actualCol = 7 - colIdx;
                                }
                                const square = toSquare(actualRow, actualCol, 'white');
                                const isSelected = selectedSquare === square;

                                return (
                                    <div
                                        key={colIdx}
                                        className={`w-14 h-14 flex items-center justify-center ${onPieceDrop ? 'cursor-pointer' : ''
                                            } ${isSelected ? 'ring-4 ring-yellow-400 ring-inset' : ''}`}
                                        style={{ backgroundColor: bgColor }}
                                        onClick={() => handleSquareClick(rowIdx, colIdx, piece)}
                                        onDragOver={handleDragOver}
                                        onDrop={(e) => handleDrop(e, rowIdx, colIdx)}
                                    >
                                        {piece && (
                                            <img
                                                src={PIECE_IMAGES[piece]}
                                                alt={piece}
                                                className={`w-12 h-12 ${onPieceDrop ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'}`}
                                                draggable={!!onPieceDrop}
                                                onDragStart={(e) => handleDragStart(e, rowIdx, colIdx, piece)}
                                                onDragEnd={handleDragEnd}
                                            />
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    ))}
                </div>

                {/* File labels */}
                <div className="flex justify-around pt-1">
                    {files.map(f => (
                        <div key={f} className="w-14 text-center text-slate-500 text-sm font-medium">{f}</div>
                    ))}
                </div>
            </div>
        </div>
    );
}
