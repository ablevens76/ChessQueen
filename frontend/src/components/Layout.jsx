import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { api } from '../api/client';
import { useGameStore } from '../state/store';

const NAV_ITEMS = [
  { to: '/', label: 'Home / Import', icon: '⚡', end: true },
  { to: '/games', label: 'My Games', icon: '📋' },
  { to: '/lesson', label: 'Lesson Mode', icon: '👑' },
  { to: '/insights', label: 'Insights & Drills', icon: '🧬' },
];

export default function Layout() {
  const [collapsed, setCollapsed] = useState(false);
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const toggleSound = useGameStore((s) => s.toggleSound);
  const health = useGameStore((s) => s.health);
  const setHealth = useGameStore((s) => s.setHealth);

  useEffect(() => {
    const controller = new AbortController();
    api
      .health(controller.signal)
      .then((data) => setHealth(data))
      .catch(() => setHealth({ status: 'offline' }));
    return () => controller.abort();
  }, [setHealth]);

  const isOnline = health?.status === 'ok';

  return (
    <div className="flex h-screen w-screen bg-slate-950 text-slate-100 overflow-hidden">
      <aside
        className={`${
          collapsed ? 'w-16' : 'w-56'
        } shrink-0 bg-slate-900 border-r border-slate-800 flex flex-col transition-all duration-200`}
      >
        <div className="h-14 px-3 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img src="/crown.svg" alt="ChessQueen" className="w-7 h-7 shrink-0" />
            {!collapsed && (
              <span className="font-bold text-lg tracking-tight text-emerald-400 truncate">
                ChessQueen
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            {collapsed ? '»' : '«'}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-2 space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              title={item.label}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                  isActive
                    ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white border border-transparent'
                }`
              }
            >
              <span className="text-base leading-none shrink-0" aria-hidden="true">
                {item.icon}
              </span>
              {!collapsed && <span className="truncate">{item.label}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-2 text-xs">
          <button
            type="button"
            onClick={toggleSound}
            className="w-full flex items-center justify-center gap-2 px-2 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
          >
            <span aria-hidden="true">{soundEnabled ? '🔊' : '🔇'}</span>
            {!collapsed && <span>{soundEnabled ? 'Audio On' : 'Audio Off'}</span>}
          </button>

          {!collapsed && (
            <div
              className={`rounded-md px-2.5 py-2 border ${
                isOnline
                  ? 'bg-slate-800/70 border-emerald-800/50 text-emerald-300'
                  : 'bg-rose-950/40 border-rose-800/50 text-rose-300'
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold">
                <span
                  className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-rose-400'}`}
                />
                {isOnline ? 'Engine Ready' : 'API Offline'}
              </div>
              {isOnline && (
                <div className="text-[11px] text-slate-400 mt-0.5 truncate" title={health.engine_name}>
                  {health.stockfish_available ? 'Stockfish UCI' : 'PeSTO Fallback'} ·{' '}
                  {health.ollama_available ? 'Qwen ON' : 'Dossier AI'}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        <Outlet />
      </main>
    </div>
  );
}
