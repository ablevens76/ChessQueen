import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { STARTING_FEN } from '../utils/chessFormat';

export default function OpeningChat({ openingName, openingMoves }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const endRef = useRef(null);

  useEffect(() => {
    if (openingName) {
      setMessages([
        {
          role: 'queen',
          text: `You selected the ${openingName}. Ask about key ideas, common traps, or start the lesson to drill it move by move.`,
        },
      ]);
    }
  }, [openingName]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async () => {
    if (!input.trim() || loading) return;
    const userMessage = input.trim();
    setInput('');
    const next = [...messages, { role: 'user', text: userMessage }];
    setMessages(next);
    setLoading(true);
    try {
      const data = await api.chatQueen({
        message: `[Opening: ${openingName}] ${userMessage}`,
        fen: STARTING_FEN,
        pgn: openingMoves || '',
        move_number: 0,
        total_moves: 0,
        history: next.slice(-6).map((m) => ({
          role: m.role === 'user' ? 'user' : 'queen',
          text: m.text.slice(0, 1000),
        })),
      });
      setMessages((prev) => [...prev, { role: 'queen', text: data.response }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'queen', text: "Couldn't reach the coach right now — try again in a moment." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div className="h-full flex flex-col bg-slate-900 border-r border-slate-800">
      <div className="p-3 bg-gradient-to-r from-purple-950 to-slate-900 border-b border-slate-800">
        <h3 className="text-sm font-bold text-purple-200">💬 Discuss Opening</h3>
        <p className="text-[11px] text-slate-400 truncate">{openingName}</p>
      </div>
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {messages.map((msg, idx) => (
          <div
            key={`${msg.role}-${idx}`}
            className={`p-2.5 rounded-lg text-xs leading-relaxed ${
              msg.role === 'queen'
                ? 'bg-purple-950/50 text-purple-100 border border-purple-800/40'
                : 'bg-slate-800 text-white ml-5 border border-slate-700'
            }`}
          >
            {msg.text}
          </div>
        ))}
        {loading && (
          <div className="p-2.5 rounded-lg text-xs bg-purple-950/40 text-purple-300 animate-pulse">
            Checking theory...
          </div>
        )}
        <div ref={endRef} />
      </div>
      <div className="p-3 border-t border-slate-800 flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask about this opening..."
          className="flex-1 px-3 py-2 bg-slate-950 border border-slate-700 rounded-md text-white placeholder-slate-500 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
          disabled={loading}
        />
        <button
          type="button"
          onClick={sendMessage}
          disabled={loading || !input.trim()}
          className="px-3 py-2 bg-purple-700 hover:bg-purple-600 disabled:opacity-50 rounded-md text-white text-xs font-semibold"
        >
          Send
        </button>
      </div>
    </div>
  );
}
