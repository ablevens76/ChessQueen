import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { evalToWinPercent, formatEval } from '../utils/chessFormat';

export default function EvalBar({
  fen,
  orientation = 'white',
  evalCp = undefined,
  mateIn = null,
  hidden = false,
}) {
  const [fetchedEval, setFetchedEval] = useState({ cp: 0, mateIn: null });
  const [loading, setLoading] = useState(false);

  const hasCachedEval = evalCp !== undefined && evalCp !== null;
  const isStartFen = !fen || fen === 'start';

  useEffect(() => {
    if (hidden || hasCachedEval || isStartFen) return;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      api
        .analyzePosition(fen, 10, controller.signal)
        .then((data) => {
          setFetchedEval({ cp: data.eval_cp ?? 0, mateIn: data.mate_in ?? null });
        })
        .catch((err) => {
          if (err.name !== 'CanceledError' && err.code !== 'ERR_CANCELED') {
            console.debug('Eval fetch skipped:', err.message);
          }
        })
        .finally(() => setLoading(false));
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [fen, hasCachedEval, hidden, isStartFen]);

  if (hidden) {
    return (
      <div className="flex flex-col items-center mr-2 self-stretch justify-center">
        <div className="w-7 flex-1 min-h-[280px] rounded-md border border-slate-700 bg-slate-800/80 flex items-center justify-center">
          <span className="text-[11px] font-bold text-slate-500 -rotate-90 whitespace-nowrap">
            HIDDEN
          </span>
        </div>
      </div>
    );
  }

  const activeCp = hasCachedEval ? evalCp : isStartFen ? 0 : fetchedEval.cp;
  const activeMate = hasCachedEval ? mateIn : isStartFen ? null : fetchedEval.mateIn;
  const whitePct = evalToWinPercent(activeCp, activeMate);
  const blackPct = 100 - whitePct;

  const topPct = orientation === 'white' ? blackPct : whitePct;
  const bottomPct = orientation === 'white' ? whitePct : blackPct;
  const topColor = orientation === 'white' ? '#1e293b' : '#f1f5f9';
  const bottomColor = orientation === 'white' ? '#f1f5f9' : '#1e293b';

  const label = formatEval(activeCp, activeMate);

  return (
    <div className="flex flex-col items-center mr-2 self-stretch">
      <div
        className={`text-[11px] font-mono font-bold mb-1 ${
          activeCp >= 0 ? 'text-slate-100' : 'text-slate-400'
        }`}
        aria-label={`Position evaluation ${label}`}
      >
        {label}
      </div>
      <div className="w-7 flex-1 min-h-[280px] rounded-md overflow-hidden border border-slate-700 flex flex-col relative shadow-inner">
        <div
          className="w-full transition-all duration-300 ease-out"
          style={{ height: `${topPct}%`, backgroundColor: topColor }}
        />
        <div
          className="w-full transition-all duration-300 ease-out"
          style={{ height: `${bottomPct}%`, backgroundColor: bottomColor }}
        />
        <div className="absolute top-1/2 left-0 right-0 h-px bg-slate-500/70" />
        {loading && (
          <div className="absolute inset-0 bg-slate-900/35 flex items-center justify-center">
            <div className="w-2 h-2 bg-emerald-400 rounded-full animate-pulse" />
          </div>
        )}
      </div>
    </div>
  );
}
