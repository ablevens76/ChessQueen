import { evalToWinPercent } from '../utils/chessFormat';

const DOT_COLORS = {
  brilliant: '#22d3ee',
  great: '#34d399',
  inaccuracy: '#facc15',
  mistake: '#fb923c',
  blunder: '#ef4444',
};

export default function EvalSparkline({ analysis = [], currentMoveIndex = -1, onSelectMove }) {
  if (!analysis || analysis.length === 0) return null;

  const width = 320;
  const height = 64;
  const midY = height / 2;
  const maxIdx = Math.max(1, analysis.length - 1);

  const points = analysis.map((m, idx) => {
    const winWhite = evalToWinPercent(m.eval_after, m.mate_after);
    const x = (idx / maxIdx) * width;
    const y = height - (winWhite / 100) * height;
    return { x, y, move: m };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `M 0 ${midY} ${points
    .map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ')} L ${width} ${midY} Z`;

  const activePoint =
    currentMoveIndex >= 0 && currentMoveIndex < points.length ? points[currentMoveIndex] : null;

  return (
    <div className="px-3 py-2 border-b border-slate-800 bg-slate-900/80">
      <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400 mb-1">
        <span>Advantage Curve</span>
        <span>Click to jump</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-16 rounded bg-slate-950 border border-slate-800 cursor-pointer overflow-hidden"
        role="img"
        aria-label="Interactive game evaluation curve"
        onClick={(e) => {
          if (!onSelectMove) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          const idx = Math.round(ratio * maxIdx);
          onSelectMove(idx);
        }}
      >
        <line x1="0" y1={midY} x2={width} y2={midY} stroke="#334155" strokeWidth="1" strokeDasharray="3 3" />
        <path d={areaPath} fill="#10b981" fillOpacity="0.22" />
        <path d={linePath} fill="none" stroke="#34d399" strokeWidth="2" />

        {points.map(({ x, y, move }) => {
          const color = DOT_COLORS[move.classification];
          if (!color) return null;
          return (
            <circle
              key={move.move_index}
              cx={x}
              cy={y}
              r={move.classification === 'blunder' || move.classification === 'brilliant' ? 3.5 : 2.5}
              fill={color}
              stroke="#0f172a"
              strokeWidth="1"
            />
          );
        })}

        {activePoint && (
          <line
            x1={activePoint.x}
            y1="0"
            x2={activePoint.x}
            y2={height}
            stroke="#f8fafc"
            strokeWidth="1.5"
            strokeOpacity="0.85"
          />
        )}
      </svg>
    </div>
  );
}
