import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useGameStore } from '../state/store';

const TABS = [
  { id: 'demo', label: '⚡ Instant Demo Pack' },
  { id: 'pgn', label: '📋 Paste / Drop PGN' },
  { id: 'sync', label: '🌐 Sync Online' },
];

export default function ImportUser() {
  const navigate = useNavigate();
  const currentUser = useGameStore((s) => s.currentUser);
  const setCurrentUser = useGameStore((s) => s.setCurrentUser);

  const [tab, setTab] = useState('demo');
  const [username, setUsername] = useState(currentUser || '');
  const [source, setSource] = useState('chesscom');
  const [pgnText, setPgnText] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const pollRef = useRef(null);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const handleSeedDemo = async () => {
    setErrorMsg('');
    setStatusMsg('Loading curated demo pack...');
    setLoading(true);
    try {
      const games = await api.seedDemoGames();
      setStatusMsg(`Loaded ${games.length} demo games! Opening Morphy's Opera Game...`);
      const firstId = games[0]?.id;
      navigate(firstId ? `/game/${firstId}` : '/games');
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || err.message || 'Could not seed demo games.');
    } finally {
      setLoading(false);
    }
  };

  const handleImportPgn = async (e) => {
    e.preventDefault();
    if (!pgnText.trim()) return;
    setErrorMsg('');
    setStatusMsg('Parsing PGN and indexing opening...');
    setLoading(true);
    try {
      const imported = await api.importPgn(pgnText);
      const target = imported[0]?.id;
      navigate(target ? `/game/${target}` : '/games');
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Invalid PGN. Make sure it includes moves.');
      setStatusMsg('');
    } finally {
      setLoading(false);
    }
  };

  const handleFileDrop = (e) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPgnText(String(reader.result || ''));
    reader.readAsText(file);
  };

  const handleSync = async (e) => {
    e.preventDefault();
    const clean = username.trim();
    if (!clean) {
      setErrorMsg('Please enter a username.');
      return;
    }
    setErrorMsg('');
    setStatusMsg(`Starting ${source === 'lichess' ? 'Lichess' : 'Chess.com'} sync for ${clean}...`);
    setLoading(true);
    setCurrentUser(clean);

    try {
      await api.syncUser(clean, source);
      if (pollRef.current) clearInterval(pollRef.current);
      let attempts = 0;
      pollRef.current = setInterval(async () => {
        attempts += 1;
        try {
          const st = await api.syncStatus(clean);
          if (st.state === 'completed') {
            clearInterval(pollRef.current);
            setLoading(false);
            setStatusMsg(`Imported ${st.imported} game(s). Redirecting...`);
            navigate('/games');
          } else if (st.state === 'error') {
            clearInterval(pollRef.current);
            setLoading(false);
            setStatusMsg('');
            setErrorMsg(st.error || 'Sync failed. Check the username and try again.');
          } else if (attempts >= 20) {
            clearInterval(pollRef.current);
            setLoading(false);
            navigate('/games');
          }
        } catch {
          clearInterval(pollRef.current);
          setLoading(false);
          navigate('/games');
        }
      }, 1200);
    } catch (err) {
      setLoading(false);
      setStatusMsg('');
      setErrorMsg(err.response?.data?.detail || err.message || 'Sync request failed.');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 md:p-10 flex items-center justify-center">
      <div className="max-w-2xl w-full bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        <div className="p-6 bg-gradient-to-br from-emerald-950/60 via-slate-900 to-purple-950/50 border-b border-slate-800">
          <div className="flex items-center gap-3 mb-2">
            <img src="/crown.svg" alt="" className="w-10 h-10" />
            <div>
              <h1 className="text-2xl font-bold text-white">ChessQueen v3.0</h1>
              <p className="text-sm text-slate-300">
                Lichess-grade Win% accuracy · Zero-hallucination tactics · Blunder Rewind drills
              </p>
            </div>
          </div>
        </div>

        <div className="flex border-b border-slate-800 bg-slate-950/50">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setErrorMsg('');
                setStatusMsg('');
              }}
              className={`flex-1 py-3 px-2 text-xs sm:text-sm font-semibold transition-colors border-b-2 ${
                tab === t.id
                  ? 'border-emerald-400 text-emerald-300 bg-slate-900'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-6">
          {tab === 'demo' && (
            <div className="space-y-4">
              <p className="text-sm text-slate-300 leading-relaxed">
                Jump straight in with <strong>zero accounts or API keys</strong>. Loads 3 curated games:
              </p>
              <ul className="space-y-2 text-xs text-slate-300 bg-slate-950/60 border border-slate-800 rounded-lg p-4">
                <li>• <strong>Morphy&apos;s Opera Game (1858)</strong> — Classic attacking sacrifice &amp; checkmate accuracy check</li>
                <li>• <strong>Club Blitz Demo</strong> — Includes <code className="text-emerald-300">[%clk]</code> timestamps for Time-Trouble &amp; Tilt telemetry</li>
                <li>• <strong>Queen&apos;s Gambit Study</strong> — Opening-to-endgame phase accuracy conversion</li>
              </ul>
              <button
                type="button"
                onClick={handleSeedDemo}
                disabled={loading}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg transition-colors disabled:opacity-50"
              >
                {loading ? 'Loading Demo Pack...' : '⚡ Launch Demo Pack & Explore'}
              </button>
            </div>
          )}

          {tab === 'pgn' && (
            <form onSubmit={handleImportPgn} className="space-y-4">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleFileDrop}
                className="border-2 border-dashed border-slate-700 hover:border-emerald-500/70 rounded-lg p-2 bg-slate-950/60 transition-colors"
              >
                <textarea
                  value={pgnText}
                  onChange={(e) => setPgnText(e.target.value)}
                  rows={8}
                  placeholder="Paste one or more PGNs here (or drop a .pgn file)..."
                  className="w-full bg-transparent text-xs font-mono text-slate-200 placeholder-slate-500 p-2 focus:outline-none resize-y"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !pgnText.trim()}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg transition-colors disabled:opacity-50"
              >
                {loading ? 'Importing...' : 'Import PGN & Open Board'}
              </button>
            </form>
          )}

          {tab === 'sync' && (
            <form onSubmit={handleSync} className="space-y-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSource('chesscom')}
                  className={`flex-1 py-2 rounded-lg text-sm font-semibold border transition-colors ${
                    source === 'chesscom'
                      ? 'bg-emerald-950 border-emerald-500 text-emerald-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  Chess.com
                </button>
                <button
                  type="button"
                  onClick={() => setSource('lichess')}
                  className={`flex-1 py-2 rounded-lg text-sm font-semibold border transition-colors ${
                    source === 'lichess'
                      ? 'bg-purple-950 border-purple-500 text-purple-200'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  Lichess
                </button>
              </div>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={`Enter ${source === 'lichess' ? 'Lichess' : 'Chess.com'} username`}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-white placeholder-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              />
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg transition-colors disabled:opacity-50"
              >
                {loading ? 'Syncing Games...' : 'Sync Public Archive'}
              </button>
            </form>
          )}

          {statusMsg && (
            <div className="mt-4 p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/60 text-emerald-200 text-xs">
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="mt-4 p-3 rounded-lg bg-rose-950/50 border border-rose-800/60 text-rose-200 text-xs" role="alert">
              {errorMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
