import { useMemo } from 'react';
import { computeBoardMaterial } from '../utils/chessFormat';

const PIECE_IMAGES = {
  Q: '/pieces/wQ.svg',
  R: '/pieces/wR.svg',
  B: '/pieces/wB.svg',
  N: '/pieces/wN.svg',
  P: '/pieces/wP.svg',
  q: '/pieces/bQ.svg',
  r: '/pieces/bR.svg',
  b: '/pieces/bB.svg',
  n: '/pieces/bN.svg',
  p: '/pieces/bP.svg',
};

export default function CapturedPieces({ fen, orientation = 'white', side }) {
  const { whiteCaptured, blackCaptured, whiteAdvantage } = useMemo(
    () => computeBoardMaterial(fen),
    [fen]
  );

  const isPlayerWhite = orientation === 'white';
  const piecesToShow =
    side === 'left'
      ? isPlayerWhite
        ? whiteCaptured
        : blackCaptured
      : isPlayerWhite
      ? blackCaptured
      : whiteCaptured;

  const showAdvantage =
    side === 'left'
      ? isPlayerWhite
        ? whiteAdvantage
        : -whiteAdvantage
      : isPlayerWhite
      ? -whiteAdvantage
      : whiteAdvantage;

  return (
    <div
      className={`hidden xl:flex flex-col ${
        side === 'left' ? 'items-end pr-2' : 'items-start pl-2'
      } gap-1 w-16 shrink-0`}
    >
      <div className="text-[10px] uppercase tracking-wider text-slate-500">
        {side === 'left' ? 'Took' : 'Lost'}
      </div>
      <div className="flex flex-wrap gap-0.5 justify-end">
        {piecesToShow.map((piece, idx) => (
          <img
            key={`${piece}-${idx}`}
            src={PIECE_IMAGES[piece]}
            alt={piece}
            className="w-4 h-4 opacity-85"
          />
        ))}
      </div>
      {showAdvantage > 0 && (
        <div className="text-xs text-emerald-400 font-bold">+{showAdvantage}</div>
      )}
    </div>
  );
}
