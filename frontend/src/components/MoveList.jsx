import { plyToMoveLabel } from '../utils/chessFormat';

export default function MoveList({ history, currentMoveIndex, bookBreakIndex = -1, onJumpToMove }) {
  const moves = history.map((h, i) => (typeof h === 'string' ? { san: h, index: i } : h));

  const rows = [];
  for (let i = 0; i < moves.length; i += 2) {
    rows.push({
      moveNumber: Math.floor(i / 2) + 1,
      whiteIndex: i,
      blackIndex: i + 1,
      white: moves[i],
      black: moves[i + 1],
    });
  }

  const getBtnClass = (moveIdx) => {
    const isCurrent = currentMoveIndex === moveIdx;
    const isBookBreak = bookBreakIndex !== -1 && moveIdx === bookBreakIndex;
    const isOffBook = bookBreakIndex !== -1 && moveIdx > bookBreakIndex;

    let cls =
      'w-full text-left px-2 py-1 rounded text-sm font-mono transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ';
    if (isCurrent) {
      cls += 'bg-emerald-600 text-white font-bold';
    } else if (isBookBreak) {
      cls += 'bg-amber-800/70 text-amber-100 font-semibold hover:bg-amber-700';
    } else if (isOffBook) {
      cls += 'text-amber-300/90 hover:bg-slate-700';
    } else {
      cls += 'text-slate-200 hover:bg-slate-700';
    }
    return cls;
  };

  return (
    <div className="h-full flex flex-col bg-slate-900 border-l border-slate-800">
      <div className="p-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
        <span className="font-bold text-sm text-slate-200">
          Moves ({Math.ceil(moves.length / 2)})
        </span>
        {bookBreakIndex > 0 && (
          <span className="text-[11px] text-amber-400 bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-800/40">
            Book: {plyToMoveLabel(bookBreakIndex)}
          </span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        <div className="space-y-0.5">
          {rows.map((row) => (
            <div key={row.moveNumber} className="grid grid-cols-[2.25rem_1fr_1fr] gap-1 items-center">
              <span className="text-xs font-mono text-slate-500 text-right pr-1">
                {row.moveNumber}.
              </span>
              {row.white ? (
                <button
                  type="button"
                  className={getBtnClass(row.whiteIndex)}
                  onClick={() => onJumpToMove(row.whiteIndex)}
                  title={row.whiteIndex === bookBreakIndex ? 'First move off book' : undefined}
                >
                  {row.white.san}
                  {row.whiteIndex === bookBreakIndex ? ' 📕' : ''}
                </button>
              ) : (
                <span />
              )}
              {row.black ? (
                <button
                  type="button"
                  className={getBtnClass(row.blackIndex)}
                  onClick={() => onJumpToMove(row.blackIndex)}
                  title={row.blackIndex === bookBreakIndex ? 'First move off book' : undefined}
                >
                  {row.black.san}
                  {row.blackIndex === bookBreakIndex ? ' 📕' : ''}
                </button>
              ) : (
                <span />
              )}
            </div>
          ))}
        </div>
        {moves.length === 0 && (
          <div className="text-slate-500 text-center py-6 text-sm">No moves yet</div>
        )}
      </div>
    </div>
  );
}
