import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useGameStore } from '../state/store';

const DRAW_CODES = new Set([
  'agreed',
  'repetition',
  'stalemate',
  'insufficient',
  'timevsinsufficient',
  '50move',
]);

export default function GameList() {
  const [games, setGames] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterQuery, setFilterQuery] = useState('');
  const [onlyMyGames, setOnlyMyGames] = useState(false);
  const navigate = useNavigate();
  const currentUser = useGameStore((s) => s.currentUser);

  const loadGames = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.listGames(onlyMyGames && currentUser ? currentUser : undefined, 100);
      setGames(data);
    } catch (e) {
      console.error('Failed to list games:', e);
    } finally {
      setLoading(false);
    }
  }, [onlyMyGames, currentUser]);

  useEffect(() => {
    loadGames();
  }, [loadGames]);

  const handleSeedDemo = async () => {
    await api.seedDemoGames();
    loadGames();
  };

  const handleDelete = async (e, id) => {
    e.stopPropagation();
    await api.deleteGame(id);
    setGames((prev) => prev.filter((g) => g.id !== id));
  };

  const getBadge = (game) => {
    const u = currentUser.toLowerCase();
    const isWhite = u && game.white_username.toLowerCase() === u;
    const isBlack = u && game.black_username.toLowerCase() === u;

    if (!isWhite && !isBlack) {
      if (game.white_result === 'win') return { label: '1-0', color: 'bg-slate-200 text-slate-900', text: `${game.white_username} won` };
      if (game.black_result === 'win') return { label: '0-1', color: 'bg-slate-700 text-white', text: `${game.black_username} won` };
      if (DRAW_CODES.has(game.white_result)) return { label: '½-½', color: 'bg-slate-600 text-white', text: 'Draw' };
      return { label: '*', color: 'bg-slate-700 text-slate-300', text: 'Unfinished' };
    }

    const myRes = isWhite ? game.white_result : game.black_result;
    const oppRes = isWhite ? game.black_result : game.white_result;
    if (myRes === 'win') return { label: 'W', color: 'bg-emerald-600 text-white', text: `Won (${oppRes})` };
    if (DRAW_CODES.has(myRes)) return { label: 'D', color: 'bg-slate-600 text-white', text: `Draw (${myRes})` };
    return { label: 'L', color: 'bg-rose-600 text-white', text: `Lost (${myRes})` };
  };

  const filtered = games.filter((g) => {
    if (!filterQuery.trim()) return true;
    const q = filterQuery.toLowerCase();
    return (
      g.white_username.toLowerCase().includes(q) ||
      g.black_username.toLowerCase().includes(q) ||
      (g.opening_name || '').toLowerCase().includes(q) ||
      (g.eco || '').toLowerCase().includes(q)
    );
  });

  if (loading) {
    return <div className="p-8 text-slate-400">Loading games...</div>;
  }

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-2xl font-bold text-emerald-400">My Games</h2>
            <p className="text-xs text-slate-400">{filtered.length} games in local SQLite archive</p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Search player or opening..."
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white placeholder-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            />
            {currentUser && (
              <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyMyGames}
                  onChange={(e) => setOnlyMyGames(e.target.checked)}
                />
                Only {currentUser}
              </label>
            )}
          </div>
        </div>

        <div className="space-y-2.5">
          {filtered.map((game) => {
            const { label, color, text } = getBadge(game);
            return (
              <div
                key={game.id}
                role="button"
                tabIndex={0}
                onClick={() => navigate(`/game/${game.id}`)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') navigate(`/game/${game.id}`);
                }}
                className="bg-slate-900 p-4 rounded-xl border border-slate-800 hover:border-emerald-500/70 cursor-pointer transition-colors flex items-center gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <div className={`w-12 h-10 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${color}`}>
                  {label}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <div className="text-sm font-bold text-white truncate">
                      {game.white_username}{' '}
                      <span className="text-slate-500 font-normal">vs</span>{' '}
                      {game.black_username}
                    </div>
                    <div className="text-xs text-slate-400">
                      {new Date(game.date_played).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span>{text}</span>
                    {game.opening_name && (
                      <span className="px-2 py-0.5 rounded-full bg-slate-800 text-emerald-300 border border-slate-700">
                        {game.eco ? `${game.eco}: ` : ''}{game.opening_name}
                      </span>
                    )}
                    {game.has_review && (
                      <span className="px-2 py-0.5 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-800/50">
                        Reviewed
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => handleDelete(e, game.id)}
                  aria-label={`Delete game ${game.white_username} vs ${game.black_username}`}
                  className="p-2 text-slate-500 hover:text-rose-400 rounded-md hover:bg-slate-800 transition-colors"
                >
                  🗑
                </button>
              </div>
            );
          })}

          {filtered.length === 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center space-y-3">
              <div className="text-3xl">♛</div>
              <p className="text-slate-300 font-medium">No games in your archive yet.</p>
              <button
                type="button"
                onClick={handleSeedDemo}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 rounded-lg text-white font-semibold text-sm transition-colors"
              >
                ⚡ Load 3 Curated Demo Games
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
