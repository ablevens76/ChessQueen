import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';

const QUICK_PROMPTS = [
  "What's the threat?",
  'Best plan here?',
  'Explain this opening',
];

function renderFormattedText(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={idx} className="px-1 py-0.5 rounded bg-slate-950/70 font-mono text-xs text-emerald-300">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export default function QueenChat({ fen, pgn, moveNumber, totalMoves }) {
  const [messages, setMessages] = useState([
    {
      role: 'queen',
      text: "Hey! I'm **The Queen** — ask about threats, plans, traps, or candidate moves. I ground every answer directly in the board state.",
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sourceTag, setSourceTag] = useState('Dossier AI');
  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (overrideText) => {
    const userMessage = (overrideText ?? input).trim();
    if (!userMessage || loading) return;

    setInput('');
    const nextHistory = [...messages, { role: 'user', text: userMessage }];
    setMessages(nextHistory);
    setLoading(true);

    try {
      const data = await api.chatQueen({
        message: userMessage,
        fen,
        pgn: pgn || '',
        move_number: moveNumber || 0,
        total_moves: totalMoves || 0,
        history: nextHistory.slice(-6).map((m) => ({
          role: m.role === 'user' ? 'user' : 'queen',
          text: m.text.slice(0, 1000),
        })),
      });
      setSourceTag(data.source?.startsWith('ollama:') ? 'Qwen + Dossier' : 'Tactical Dossier');
      setMessages((prev) => [...prev, { role: 'queen', text: data.response }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'queen',
          text: "I couldn't reach the analysis server right now. Check that the backend API is running and try again.",
        },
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
    <div className="flex flex-col h-full bg-slate-900 border-r border-slate-800">
      <div className="p-3 bg-gradient-to-r from-purple-950 to-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-purple-200 flex items-center gap-1.5">
            <span aria-hidden="true">👑</span> The Queen
          </h3>
          <p className="text-[11px] text-slate-400">Zero-Hallucination Chess Coach</p>
        </div>
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-900/50 border border-purple-700/50 text-purple-200">
          {sourceTag}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {messages.map((msg, idx) => (
          <div
            key={`${msg.role}-${idx}`}
            className={`p-2.5 rounded-lg text-xs leading-relaxed ${
              msg.role === 'queen'
                ? 'bg-purple-950/50 text-purple-100 border border-purple-800/40'
                : 'bg-slate-800 text-slate-100 ml-5 border border-slate-700'
            }`}
          >
            {renderFormattedText(msg.text)}
          </div>
        ))}
        {loading && (
          <div className="p-2.5 bg-purple-950/40 border border-purple-800/30 rounded-lg text-purple-300 text-xs animate-pulse">
            Analyzing board tactics...
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      <div className="px-3 pt-2 flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading}
            onClick={() => sendMessage(q)}
            className="text-[11px] px-2 py-1 rounded-full bg-slate-800 hover:bg-purple-900/60 border border-slate-700 text-slate-300 hover:text-purple-100 transition-colors disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      <div className="p-3 border-t border-slate-800 mt-2">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask The Queen..."
            aria-label="Message The Queen chess coach"
            className="flex-1 bg-slate-950 border border-slate-700 rounded-md px-3 py-2 text-xs text-white placeholder-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
            disabled={loading}
          />
          <button
            type="button"
            onClick={() => sendMessage()}
            disabled={loading || !input.trim()}
            className="px-3 py-2 bg-purple-700 hover:bg-purple-600 text-white rounded-md font-semibold text-xs transition-colors disabled:opacity-50"
          >
            Ask
          </button>
        </div>
      </div>
    </div>
  );
}
