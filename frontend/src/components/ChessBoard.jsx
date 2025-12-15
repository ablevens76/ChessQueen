import { useMemo } from 'react';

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

export default function ChessBoard({ position, orientation = 'white' }) {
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
                <div className="border-2 border-slate-600 rounded shadow-2xl overflow-hidden">
                    {displayBoard.map((row, rowIdx) => (
                        <div key={rowIdx} className="flex">
                            {row.map((piece, colIdx) => {
                                const isLight = (rowIdx + colIdx) % 2 === 0;
                                const bgColor = isLight ? '#eeeed2' : '#769656';

                                return (
                                    <div
                                        key={colIdx}
                                        className="w-14 h-14 flex items-center justify-center"
                                        style={{ backgroundColor: bgColor }}
                                    >
                                        {piece && (
                                            <img
                                                src={PIECE_IMAGES[piece]}
                                                alt={piece}
                                                className="w-12 h-12 pointer-events-none"
                                                draggable={false}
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
