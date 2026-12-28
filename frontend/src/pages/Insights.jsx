import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Chess } from 'chess.js';
import { api } from '../api/client';
import { useGameStore } from '../state/store';
import { sound } from '../utils/sound';
import ChessBoard from '../components/ChessBoard';

export default function Insights() {
  const navigate = useNavigate();
  const currentUser = useGameStore((s) => s.currentUser);
  const soundEnabled = useGameStore((s) => s.soundEnabled);

  const [data, setData] = useState(null);
  const [puzzles, setPuzzles] = useState([]);
  const [activePuzzleIdx, setActivePuzzleIdx] = useState(0);
  const [puzzleMsg, setPuzzleMsg] = useState('');
  const [usedHint, setUsedHint] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ins, puz] = await Promise.all([
        api.getInsights(currentUser || undefined),
        api.listPuzzles(false),
      ]);
      setData(ins);
      setPuzzles(puz);
    } catch (e) {
      console.error('Insights load failed:', e);
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const activePuzzle = puzzles[activePuzzleIdx] || null;

  const handlePuzzleDrop = async (from, to, promotion) => {
    if (!activePuzzle) return false;
    const chess = new Chess(activePuzzle.fen);
    let moved;
    try {
      moved = chess.move({ from, to, promotion: promotion || 'q' });
    } catch {
      return false;
    }
    if (!moved) return false;
    const uci = `${from}${to}${moved.promotion || ''}`;
    try {
      const res = await api.attemptPuzzle(activePuzzle.id, uci, usedHint);
      if (res.correct) {
        if (soundEnabled) sound.success();
        setPuzzleMsg(`✓ Solved! ${res.expected_move_san} — scheduled via SM-2 for +${res.puzzle?.interval_days || 1}d.`);
      } else {
        if (soundEnabled) sound.blunder();
        setPuzzleMsg(`Not ${moved.san} — look for the tactical shot (hint available).`);
      }
      return res.correct;
    } catch {
      setPuzzleMsg('Could not verify move.');
      return false;
    }
  };

  if (loading) return <div className="p-8 text-slate-400">Building Weakness Genome...</div>;
  if (!data) return <div className="p-8 text-slate-400">No insights available yet.</div>;

  const phaseRows = [
    { label: 'Opening', value: data.phase_accuracy?.opening },
    { label: 'Middlegame', value: data.phase_accuracy?.middlegame },
    { label: 'Endgame', value: data.phase_accuracy?.endgame },
  ];
  const maxMotif = Math.max(1, ...(data.blindspots || []).map((b) => b.count));

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-emerald-400">🧬 Weakness Genome &amp; Drills</h1>
            <p className="text-xs text-slate-400">
              Cross-game phase accuracy, tilt cascades, time-trouble telemetry, and SM-2 personal puzzles
            </p>
          </div>
          <button
            type="button"
            onClick={loadAll}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700"
          >
            ↻ Refresh
          </button>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-400">Games / Analyzed</div>
            <div className="text-2xl font-bold text-white mt-1">
              {data.total_games} <span className="text-sm font-normal text-slate-500">/ {data.analyzed_games}</span>
            </div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-400">Avg Win% Accuracy</div>
            <div className="text-2xl font-bold text-emerald-400 mt-1">
              {data.avg_accuracy !== null ? `${data.avg_accuracy.toFixed(1)}%` : '—'}
            </div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-400">Tilt Cascade Index</div>
            <div className="text-2xl font-bold text-amber-400 mt-1">{data.tilt_cascade_pct.toFixed(0)}%</div>
            <div className="text-[11px] text-slate-500">
              {data.cascade_mistakes}/{data.total_mistakes} clustered errors
            </div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-400">Personal Puzzles Due</div>
            <div className="text-2xl font-bold text-purple-300 mt-1">
              {data.puzzles_due} <span className="text-sm font-normal text-slate-500">/ {data.puzzles_total}</span>
            </div>
          </div>
        </div>

        {/* Recommendations */}
        {data.recommendations?.length > 0 && (
          <div className="bg-purple-950/30 border border-purple-800/50 rounded-xl p-4 space-y-1.5">
            <div className="text-xs font-bold text-purple-300 uppercase tracking-wider">Coach Prescriptions</div>
            {data.recommendations.map((rec, i) => (
              <div key={i} className="text-sm text-purple-100">• {rec}</div>
            ))}
          </div>
        )}

        <div className="grid lg:grid-cols-2 gap-5">
          {/* Phase Accuracy + Time Trouble */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="font-bold text-sm text-white">Phase Accuracy &amp; Clock Telemetry</h2>
            <div className="space-y-3">
              {phaseRows.map((p) => (
                <div key={p.label} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300">{p.label}</span>
                    <span className="font-mono text-emerald-300">
                      {p.value !== null && p.value !== undefined ? `${p.value.toFixed(1)}%` : '—'}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(0, p.value || 0))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-800 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg bg-slate-950 p-3 border border-slate-800">
                <div className="text-slate-400">Clock ≥ 60s</div>
                <div className="text-lg font-bold text-emerald-300">
                  {data.time_telemetry?.normal_accuracy !== null
                    ? `${data.time_telemetry.normal_accuracy.toFixed(1)}%`
                    : '—'}
                </div>
              </div>
              <div className="rounded-lg bg-slate-950 p-3 border border-slate-800">
                <div className="text-slate-400">Time Trouble &lt; 60s</div>
                <div className="text-lg font-bold text-rose-300">
                  {data.time_telemetry?.time_trouble_accuracy !== null
                    ? `${data.time_telemetry.time_trouble_accuracy.toFixed(1)}%`
                    : '—'}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="font-bold text-xs text-slate-300">Tactical Blindspot Histogram</div>
              {data.blindspots?.length > 0 ? (
                data.blindspots.map((b) => (
                  <div key={b.motif} className="flex items-center gap-2 text-xs">
                    <span className="w-28 text-slate-400 capitalize truncate">
                      {b.motif.replace(/_/g, ' ')}
                    </span>
                    <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-rose-500"
                        style={{ width: `${(b.count / maxMotif) * 100}%` }}
                      />
                    </div>
                    <span className="w-6 text-right font-mono text-slate-300">{b.count}</span>
                  </div>
                ))
              ) : (
                <div className="text-xs text-slate-500">Analyze games to populate tactical blindspots.</div>
              )}
            </div>
          </div>

          {/* Personal SM-2 Puzzle Trainer */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col items-center gap-3">
            <div className="w-full flex items-center justify-between">
              <h2 className="font-bold text-sm text-white">⚡ Personal Blunder Puzzles (SM-2)</h2>
              {activePuzzle && (
                <span className="text-[11px] font-mono text-slate-400">
                  {activePuzzleIdx + 1} / {puzzles.length}
                </span>
              )}
            </div>

            {activePuzzle ? (
              <>
                <div className="w-full text-xs text-amber-200 bg-amber-950/40 border border-amber-800/50 rounded-lg px-3 py-2">
                  You played <code>{activePuzzle.played_move_san}</code> (-{activePuzzle.win_loss.toFixed(1)}% Win%). Find the best move for{' '}
                  <strong>{activePuzzle.side}</strong>!
                </div>
                <ChessBoard
                  position={activePuzzle.fen}
                  orientation={activePuzzle.side === 'black' ? 'black' : 'white'}
                  onPieceDrop={handlePuzzleDrop}
                  hintSquare={usedHint ? activePuzzle.best_move_uci.slice(0, 2) : null}
                  className="max-w-[340px]"
                />
                {puzzleMsg && <div className="text-xs text-emerald-300 font-medium text-center">{puzzleMsg}</div>}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setUsedHint(true)}
                    className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-amber-300 border border-slate-700"
                  >
                    💡 Hint
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePuzzleIdx((i) => (i + 1) % puzzles.length);
                      setPuzzleMsg('');
                      setUsedHint(false);
                    }}
                    className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-xs text-white font-semibold"
                  >
                    Next Puzzle →
                  </button>
                </div>
              </>
            ) : (
              <div className="py-12 text-center text-sm text-slate-500">
                Analyze a game in Game Review — serious blunders automatically become spaced-repetition puzzles here!
              </div>
            )}
          </div>
        </div>

        {/* Opening Repertoire Leak Table */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 overflow-x-auto">
          <h2 className="font-bold text-sm text-white mb-3">Opening Repertoire &amp; 1-Click Lesson Links</h2>
          {data.repertoire?.length > 0 ? (
            <table className="w-full text-xs text-left">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3">ECO</th>
                  <th className="py-2 pr-3">Opening</th>
                  <th className="py-2 pr-3">Side</th>
                  <th className="py-2 pr-3">W / D / L</th>
                  <th className="py-2 pr-3">Avg Exit</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {data.repertoire.map((r) => (
                  <tr key={`${r.eco}-${r.name}-${r.color}`}>
                    <td className="py-2 pr-3 font-mono text-emerald-400">{r.eco}</td>
                    <td className="py-2 pr-3 text-slate-200 font-medium">{r.name}</td>
                    <td className="py-2 pr-3 capitalize text-slate-400">{r.color}</td>
                    <td className="py-2 pr-3 font-mono">
                      <span className="text-emerald-400">{r.wins}</span> /{' '}
                      <span className="text-slate-400">{r.draws}</span> /{' '}
                      <span className="text-rose-400">{r.losses}</span>
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-400">
                      {r.avg_book_exit_move !== null ? `move ${r.avg_book_exit_move}` : '—'}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() => navigate(`/lesson?eco=${encodeURIComponent(r.eco)}&color=${r.color}`)}
                        className="px-2.5 py-1 rounded bg-purple-700 hover:bg-purple-600 text-white font-semibold"
                      >
                        👑 Practice
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="text-xs text-slate-500">Import or seed games to see your opening repertoire breakdown.</div>
          )}
        </div>
      </div>
    </div>
  );
}
