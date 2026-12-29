import { useEffect, useRef } from 'react';
import EvalSparkline from './EvalSparkline';
import { formatClock, formatEval } from '../utils/chessFormat';

const CLASSIFICATION_STYLES = {
  book: 'text-emerald-300 bg-emerald-950/40 border-emerald-800/40',
  forced: 'text-slate-300 bg-slate-800/40 border-slate-700/40',
  brilliant: 'text-cyan-300 bg-cyan-950/50 border-cyan-700/50',
  great: 'text-teal-300 bg-teal-950/50 border-teal-700/50',
  best: 'text-emerald-300 bg-emerald-950/30 border-emerald-800/30',
  excellent: 'text-slate-200 bg-slate-800/40 border-slate-700/40',
  good: 'text-slate-300 bg-slate-800/30 border-slate-700/30',
  inaccuracy: 'text-amber-300 bg-amber-950/40 border-amber-700/50',
  mistake: 'text-orange-300 bg-orange-950/40 border-orange-700/50',
  blunder: 'text-rose-300 bg-rose-950/50 border-rose-700/60',
};

function renderBold(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) =>
    p.startsWith('**') && p.endsWith('**') ? (
      <strong key={i} className="font-semibold text-white">
        {p.slice(2, -2)}
      </strong>
    ) : (
      <span key={i}>{p}</span>
    )
  );
}

export default function GameReviewPanel({
  analysis,
  summary,
  currentMoveIndex,
  onMoveClick,
  isPlaying,
  onPlayPause,
  isLoading,
  drillCount = 0,
  onStartDrill,
  drillActive = false,
}) {
  const panelRef = useRef(null);

  useEffect(() => {
    if (panelRef.current && analysis.length > 0 && !drillActive) {
      const currentItem = panelRef.current.querySelector(`[data-move="${currentMoveIndex}"]`);
      if (currentItem) {
        currentItem.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }, [currentMoveIndex, analysis, drillActive]);

  if (isLoading) {
    return (
      <div className="h-full flex flex-col bg-slate-900 border-l border-slate-800">
        <div className="p-3 bg-gradient-to-r from-indigo-950 to-slate-900 border-b border-slate-800">
          <h3 className="text-sm font-bold text-indigo-300">🎬 Game Review</h3>
        </div>
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="text-center">
            <div className="animate-spin w-8 h-8 border-4 border-indigo-400 border-t-transparent rounded-full mx-auto mb-3" />
            <p className="text-slate-300 text-sm font-medium">Running single-pass analysis...</p>
            <p className="text-slate-500 text-xs mt-1">Computing Win% accuracy &amp; motifs</p>
          </div>
        </div>
      </div>
    );
  }

  if (!analysis || analysis.length === 0) {
    return (
      <div className="h-full flex flex-col bg-slate-900 border-l border-slate-800">
        <div className="p-3 bg-gradient-to-r from-indigo-950 to-slate-900 border-b border-slate-800">
          <h3 className="text-sm font-bold text-indigo-300">🎬 Game Review</h3>
        </div>
        <div className="flex-1 flex items-center justify-center p-6 text-center text-sm text-slate-500">
          Click <strong className="text-indigo-300 mx-1">Analyze Game</strong> to unlock Win% accuracy, tactical arrows, and Blunder Rewind drills.
        </div>
      </div>
    );
  }

  const counts = analysis.reduce((acc, m) => {
    acc[m.classification] = (acc[m.classification] || 0) + 1;
    return acc;
  }, {});

  return (
    <div className="h-full flex flex-col bg-slate-900 border-l border-slate-800">
      <div className="p-3 bg-gradient-to-r from-indigo-950 to-slate-900 border-b border-slate-800 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-indigo-200">🎬 Game Review</h3>
          <button
            type="button"
            onClick={onPlayPause}
            className={`px-2.5 py-1 rounded text-xs font-bold transition-colors ${
              isPlaying ? 'bg-rose-600 hover:bg-rose-500 text-white' : 'bg-indigo-600 hover:bg-indigo-500 text-white'
            }`}
          >
            {isPlaying ? '⏸ Pause' : '▶ Auto-Play'}
          </button>
        </div>

        {summary && (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded bg-slate-950/70 border border-slate-800 p-2">
              <div className="text-[10px] text-slate-500 uppercase">White</div>
              <div className="font-bold text-white">{summary.white_accuracy?.toFixed(1)}% Acc</div>
              <div className="text-[10px] text-slate-400">
                ~{summary.white_rating} ±{summary.white_rating_detail?.ci ?? 150}
              </div>
            </div>
            <div className="rounded bg-slate-950/70 border border-slate-800 p-2">
              <div className="text-[10px] text-slate-500 uppercase">Black</div>
              <div className="font-bold text-slate-200">{summary.black_accuracy?.toFixed(1)}% Acc</div>
              <div className="text-[10px] text-slate-400">
                ~{summary.black_rating} ±{summary.black_rating_detail?.ci ?? 150}
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-1 text-[11px]">
          {counts.brilliant > 0 && <span className="px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-300">!! {counts.brilliant}</span>}
          {counts.great > 0 && <span className="px-1.5 py-0.5 rounded bg-teal-950 text-teal-300">! {counts.great}</span>}
          {counts.inaccuracy > 0 && <span className="px-1.5 py-0.5 rounded bg-amber-950 text-amber-300">?! {counts.inaccuracy}</span>}
          {counts.mistake > 0 && <span className="px-1.5 py-0.5 rounded bg-orange-950 text-orange-300">? {counts.mistake}</span>}
          {counts.blunder > 0 && <span className="px-1.5 py-0.5 rounded bg-rose-950 text-rose-300">?? {counts.blunder}</span>}
        </div>

        {drillCount > 0 && onStartDrill && !drillActive && (
          <button
            type="button"
            onClick={onStartDrill}
            className="w-full py-1.5 px-3 rounded-md bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold text-xs transition-colors"
          >
            ⚡ Blunder Rewind — Drill Mistakes ({drillCount})
          </button>
        )}
      </div>

      <EvalSparkline analysis={analysis} currentMoveIndex={currentMoveIndex} onSelectMove={onMoveClick} />

      <div ref={panelRef} className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {analysis.map((move) => {
          const isCurrent = currentMoveIndex === move.move_index;
          const styleClass = CLASSIFICATION_STYLES[move.classification] || CLASSIFICATION_STYLES.good;
          const clockLabel = formatClock(move.clock_seconds);
          const evalText = formatEval(move.eval_after, move.mate_after);

          return (
            <button
              key={move.move_index}
              type="button"
              data-move={move.move_index}
              onClick={() => onMoveClick(move.move_index)}
              className={`w-full text-left p-2 rounded-md border transition-all ${styleClass} ${
                isCurrent ? 'ring-2 ring-indigo-400' : 'hover:brightness-110'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-mono text-slate-400">
                    {Math.floor(move.move_index / 2) + 1}.{move.is_white ? '' : '..'}
                  </span>
                  <span className="font-bold text-xs font-mono">
                    {move.emoji} {move.move}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400">
                  {clockLabel && <span>⏱ {clockLabel}</span>}
                  <span>{evalText}</span>
                </div>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">{renderBold(move.commentary)}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
