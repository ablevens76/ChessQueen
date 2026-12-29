import axios from 'axios';

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '',
  timeout: 60000,
  headers: { 'Content-Type': 'application/json' },
});

export const api = {
  health: (signal) => apiClient.get('/api/health', { signal }).then((r) => r.data),
  listGames: (username, limit = 50, signal) =>
    apiClient
      .get('/api/games', {
        params: { ...(username ? { username } : {}), limit },
        signal,
      })
      .then((r) => r.data),
  getGame: (gameId, signal) => apiClient.get(`/api/game/${encodeURIComponent(gameId)}`, { signal }).then((r) => r.data),
  deleteGame: (gameId) => apiClient.delete(`/api/game/${encodeURIComponent(gameId)}`).then((r) => r.data),
  seedDemoGames: () => apiClient.post('/api/games/seed-demo').then((r) => r.data),
  importPgn: (pgnText) => apiClient.post('/api/games/import-pgn', { pgn_text: pgnText }).then((r) => r.data),
  syncUser: (username, source = 'chesscom') =>
    apiClient.post(`/api/sync/${encodeURIComponent(username)}`, null, { params: { source } }).then((r) => r.data),
  syncStatus: (username, signal) =>
    apiClient.get(`/api/sync/status/${encodeURIComponent(username)}`, { signal }).then((r) => r.data),
  analyzeOpeningEco: (moves, signal) =>
    apiClient.post('/api/analyze/opening/eco', moves, { signal }).then((r) => r.data),
  analyzePosition: (fen, depth = 12, signal) =>
    apiClient.get('/api/chat/analyze', { params: { fen, depth }, signal }).then((r) => r.data),
  reviewGame: (payload, signal) =>
    apiClient.post('/api/review/analyze-game', payload, { signal }).then((r) => r.data),
  chatQueen: (payload, signal) =>
    apiClient.post('/api/chat/queen', payload, { signal }).then((r) => r.data),
  listOpenings: (eco, signal) =>
    apiClient.get('/api/lesson/openings', { params: eco ? { eco } : {}, signal }).then((r) => r.data),
  startLesson: (payload) => apiClient.post('/api/lesson/start', payload).then((r) => r.data),
  submitLessonMove: (payload) => apiClient.post('/api/lesson/move', payload).then((r) => r.data),
  getInsights: (username, signal) =>
    apiClient.get('/api/insights', { params: username ? { username } : {}, signal }).then((r) => r.data),
  listPuzzles: (dueOnly = false, signal) =>
    apiClient.get('/api/puzzles', { params: { due_only: dueOnly, limit: 100 }, signal }).then((r) => r.data),
  attemptPuzzle: (puzzleId, moveUci, usedHint = false) =>
    apiClient
      .post(`/api/puzzles/${encodeURIComponent(puzzleId)}/attempt`, { move_uci: moveUci, used_hint: usedHint })
      .then((r) => r.data),
};
