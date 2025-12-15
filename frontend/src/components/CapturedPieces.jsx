import { useMemo } from 'react';

// Piece images mapping
const PIECE_IMAGES = {
    'K': '/pieces/wK.svg', 'Q': '/pieces/wQ.svg', 'R': '/pieces/wR.svg',
    'B': '/pieces/wB.svg', 'N': '/pieces/wN.svg', 'P': '/pieces/wP.svg',
    'k': '/pieces/bK.svg', 'q': '/pieces/bQ.svg', 'r': '/pieces/bR.svg',
    'b': '/pieces/bB.svg', 'n': '/pieces/bN.svg', 'p': '/pieces/bP.svg',
};

// Piece values for sorting
const PIECE_VALUES = { 'q': 9, 'r': 5, 'b': 3, 'n': 3, 'p': 1 };

// Starting material
const STARTING_PIECES = {
    white: { K: 1, Q: 1, R: 2, B: 2, N: 2, P: 8 },
    black: { k: 1, q: 1, r: 2, b: 2, n: 2, p: 8 }
};

function parseFenPieces(fen) {
    const board = fen.split(' ')[0];
    const pieces = {
        white: { K: 0, Q: 0, R: 0, B: 0, N: 0, P: 0 },
        black: { k: 0, q: 0, r: 0, b: 0, n: 0, p: 0 }
    };

    for (const char of board) {
        if (char >= 'A' && char <= 'Z') {
            pieces.white[char] = (pieces.white[char] || 0) + 1;
        } else if (char >= 'a' && char <= 'z') {
            pieces.black[char] = (pieces.black[char] || 0) + 1;
        }
    }
    return pieces;
}

function getCapturedPieces(currentPieces) {
    const captured = { white: [], black: [] };

    // White pieces captured by black
    for (const piece of Object.keys(STARTING_PIECES.white)) {
        const missing = STARTING_PIECES.white[piece] - (currentPieces.white[piece] || 0);
        for (let i = 0; i < missing; i++) {
            captured.black.push(piece);
        }
    }

    // Black pieces captured by white
    for (const piece of Object.keys(STARTING_PIECES.black)) {
        const missing = STARTING_PIECES.black[piece] - (currentPieces.black[piece] || 0);
        for (let i = 0; i < missing; i++) {
            captured.white.push(piece);
        }
    }

    // Sort by value (highest first, then alphabetically)
    const sortPieces = (pieces) =>
        pieces.sort((a, b) => (PIECE_VALUES[b.toLowerCase()] || 0) - (PIECE_VALUES[a.toLowerCase()] || 0));

    captured.white = sortPieces(captured.white);
    captured.black = sortPieces(captured.black);

    return captured;
}

function calculateMaterialAdvantage(captured) {
    let whiteAdvantage = 0;

    for (const piece of captured.white) {
        whiteAdvantage += PIECE_VALUES[piece.toLowerCase()] || 0;
    }
    for (const piece of captured.black) {
        whiteAdvantage -= PIECE_VALUES[piece.toLowerCase()] || 0;
    }

    return whiteAdvantage;
}

export default function CapturedPieces({ fen, orientation = 'white', side }) {
    const { captured, materialAdvantage } = useMemo(() => {
        if (!fen || fen === 'start') {
            return { captured: { white: [], black: [] }, materialAdvantage: 0 };
        }
        const currentPieces = parseFenPieces(fen);
        const captured = getCapturedPieces(currentPieces);
        const materialAdvantage = calculateMaterialAdvantage(captured);
        return { captured, materialAdvantage };
    }, [fen]);

    // Determine which pieces to show based on side and orientation
    // side='left' shows player's captures (opponent's pieces captured)
    // side='right' shows opponent's captures (player's pieces captured)
    const isPlayerWhite = orientation === 'white';

    let piecesToShow, capturer;
    if (side === 'left') {
        // Player's captures (pieces they took)
        piecesToShow = isPlayerWhite ? captured.white : captured.black;
        capturer = isPlayerWhite ? 'white' : 'black';
    } else {
        // Opponent's captures (pieces taken from player)
        piecesToShow = isPlayerWhite ? captured.black : captured.white;
        capturer = isPlayerWhite ? 'black' : 'white';
    }

    // Material advantage for this side
    const showAdvantage = side === 'left'
        ? (isPlayerWhite ? materialAdvantage : -materialAdvantage)
        : (isPlayerWhite ? -materialAdvantage : materialAdvantage);

    return (
        <div className={`flex flex-col ${side === 'left' ? 'items-end pr-2' : 'items-start pl-2'} gap-1 min-w-[60px]`}>
            <div className="text-xs text-slate-500 mb-1">
                {side === 'left' ? 'You took' : 'They took'}
            </div>
            <div className="flex flex-wrap gap-0.5 max-w-[60px]">
                {piecesToShow.map((piece, idx) => (
                    <img
                        key={idx}
                        src={PIECE_IMAGES[piece]}
                        alt={piece}
                        className="w-5 h-5 opacity-80"
                    />
                ))}
            </div>
            {showAdvantage > 0 && (
                <div className="text-xs text-emerald-400 font-bold">
                    +{showAdvantage}
                </div>
            )}
        </div>
    );
}
