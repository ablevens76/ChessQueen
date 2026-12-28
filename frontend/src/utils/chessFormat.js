import { Chess } from 'chess.js';

export const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const PIECE_VALUES = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export const PIECE_FULL_NAMES = {
  K: 'White King',
  Q: 'White Queen',
  R: 'White Rook',
  B: 'White Bishop',
  N: 'White Knight',
  P: 'White Pawn',
  k: 'Black King',
  q: 'Black Queen',
  r: 'Black Rook',
  b: 'Black Bishop',
  n: 'Black Knight',
  p: 'Black Pawn',
};

const WIN_K = 0.00368208;

/**
 * Format centipawn or mate score safely for display (`M3`, `-M2`, `+1.45`, `0.00`).
 */
export function formatEval(evalCp, mateIn = null) {
  if (mateIn !== null && mateIn !== undefined && mateIn !== 0) {
    return mateIn > 0 ? `M${mateIn}` : `-M${Math.abs(mateIn)}`;
  }
  const cp = Number(evalCp || 0);
  if (Math.abs(cp) >= 9500) {
    return cp > 0 ? 'M' : '-M';
  }
  if (cp === 0) return '0.00';
  return `${cp > 0 ? '+' : ''}${(cp / 100).toFixed(2)}`;
}

/**
 * Convert White-perspective centipawn or mate score into Lichess expected Win% [0, 100].
 */
export function evalToWinPercent(evalCp, mateIn = null) {
  if (mateIn !== null && mateIn !== undefined && mateIn !== 0) {
    return mateIn > 0 ? 100 : 0;
  }
  const cp = Number(evalCp || 0);
  if (Math.abs(cp) >= 9500) return cp > 0 ? 100 : 0;
  const clamped = Math.max(-5000, Math.min(5000, cp));
  return 100 / (1 + Math.exp(-WIN_K * clamped));
}

export function plyToMoveLabel(ply) {
  if (!ply || ply <= 0) return 'start';
  const fullMove = Math.ceil(ply / 2);
  return ply % 2 === 0 ? `${fullMove}...` : `${fullMove}.`;
}

export function parseUciMove(uci) {
  if (!uci || typeof uci !== 'string' || uci.length < 4) return null;
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length >= 5 ? uci[4] : undefined,
  };
}

/**
 * Compute captured pieces and true on-board material advantage (promotion-safe!).
 */
export function computeBoardMaterial(fen) {
  const safeFen = !fen || fen === 'start' ? STARTING_FEN : fen;
  const boardPart = safeFen.split(' ')[0];
  const counts = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
  };
  let whiteMat = 0;
  let blackMat = 0;

  for (const ch of boardPart) {
    if (ch >= 'A' && ch <= 'Z') {
      const lower = ch.toLowerCase();
      if (lower in counts.w) {
        counts.w[lower] += 1;
        whiteMat += PIECE_VALUES[lower] || 0;
      }
    } else if (ch >= 'a' && ch <= 'z') {
      if (ch in counts.b) {
        counts.b[ch] += 1;
        blackMat += PIECE_VALUES[ch] || 0;
      }
    }
  }

  const start = { q: 1, r: 2, b: 2, n: 2, p: 8 };
  const whiteCaptured = []; // black pieces missing
  const blackCaptured = []; // white pieces missing

  for (const pt of ['q', 'r', 'b', 'n', 'p']) {
    const missingBlack = Math.max(0, start[pt] - counts.b[pt]);
    for (let i = 0; i < missingBlack; i++) whiteCaptured.push(pt);
    const missingWhite = Math.max(0, start[pt] - counts.w[pt]);
    for (let i = 0; i < missingWhite; i++) blackCaptured.push(pt.toUpperCase());
  }

  return {
    whiteCaptured,
    blackCaptured,
    whiteAdvantage: whiteMat - blackMat,
  };
}

/**
 * Client-side Threat X-Ray: detects hanging/undefended attacked pieces & losing exchanges.
 * Runs in <1ms via chess.js with zero backend calls.
 */
export function computeThreatXRay(fen) {
  const safeFen = !fen || fen === 'start' ? STARTING_FEN : fen;
  let chess;
  try {
    chess = new Chess(safeFen);
  } catch {
    return [];
  }

  const threats = [];
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece || piece.type === 'k') continue;
      const opp = piece.color === 'w' ? 'b' : 'w';
      const attackers = chess.attackers(piece.square, opp);
      if (attackers.length === 0) continue;
      const defenders = chess.attackers(piece.square, piece.color);
      const myVal = PIECE_VALUES[piece.type] || 1;

      let lowestAttackerVal = 99;
      for (const aSq of attackers) {
        const aPiece = chess.get(aSq);
        if (aPiece) {
          const av = PIECE_VALUES[aPiece.type] || 1;
          if (av < lowestAttackerVal) lowestAttackerVal = av;
        }
      }

      if (defenders.length === 0) {
        threats.push({ square: piece.square, kind: 'hanging', color: piece.color, piece: piece.type });
      } else if (lowestAttackerVal < myVal || attackers.length > defenders.length) {
        threats.push({ square: piece.square, kind: 'danger', color: piece.color, piece: piece.type });
      }
    }
  }
  return threats;
}

/**
 * Parse a PGN into precomputed FEN snapshots and verbose move metadata for O(1) stepping.
 */
export function parsePgnTimeline(pgnText) {
  const chess = new Chess();
  chess.loadPgn(pgnText);
  const verboseMoves = chess.history({ verbose: true });

  const replay = new Chess();
  const fens = [replay.fen()];
  const lastMoves = [null];
  const inCheckSquares = [replay.inCheck() ? findKingSquare(replay, replay.turn()) : null];
  const sanMoves = [];

  for (const m of verboseMoves) {
    replay.move(m);
    fens.push(replay.fen());
    lastMoves.push({ from: m.from, to: m.to });
    sanMoves.push(m.san);
    inCheckSquares.push(replay.inCheck() ? findKingSquare(replay, replay.turn()) : null);
  }

  return { fens, lastMoves, inCheckSquares, sanMoves, verboseMoves };
}

export function findKingSquare(chessInstance, color) {
  const board = chessInstance.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type === 'k' && p.color === color) {
        return p.square;
      }
    }
  }
  return null;
}

export function formatClock(seconds) {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return null;
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}
