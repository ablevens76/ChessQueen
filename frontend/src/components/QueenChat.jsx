import { useState, useRef, useEffect } from 'react';
import axios from 'axios';

export default function QueenChat({ fen, pgn, moveNumber, totalMoves }) {
    const [messages, setMessages] = useState([
        { role: 'queen', text: "Hey! I'm The Queen - your chess coach. Ask me about any move or position. I'll show you what's strong, what's risky, and what traps to watch for. 👑" }
    ]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const chatEndRef = useRef(null);

    const scrollToBottom = () => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    useEffect(scrollToBottom, [messages]);

    const sendMessage = async () => {
        if (!input.trim() || loading) return;

        const userMessage = input.trim();
        setInput('');
        setMessages(prev => [...prev, { role: 'user', text: userMessage }]);
        setLoading(true);

        try {
            const res = await axios.post('/api/chat/queen', {
                message: userMessage,
                fen: fen,
                pgn: pgn,
                move_number: moveNumber,
                total_moves: totalMoves
            });
            setMessages(prev => [...prev, { role: 'queen', text: res.data.response }]);
        } catch (err) {
            setMessages(prev => [...prev, {
                role: 'queen',
                text: "Alas, I seem to be having trouble connecting to my royal counsel. Please ensure Ollama is running with Qwen. 🏰"
            }]);
        } finally {
            setLoading(false);
        }
    };

    const handleKeyPress = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    };

    return (
        <div className="flex flex-col h-full bg-slate-800 border-r border-slate-700">
            {/* Header */}
            <div className="p-3 bg-gradient-to-r from-purple-900 to-slate-900 border-b border-slate-700">
                <h3 className="text-lg font-bold text-purple-300 flex items-center gap-2">
                    👑 The Queen
                </h3>
                <p className="text-xs text-slate-400">Your Royal Chess Advisor</p>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
                {messages.map((msg, idx) => (
                    <div
                        key={idx}
                        className={`p-3 rounded-lg text-sm ${msg.role === 'queen'
                            ? 'bg-purple-900/40 text-purple-100 border border-purple-800/50'
                            : 'bg-slate-700 text-slate-200 ml-4'
                            }`}
                    >
                        {msg.text}
                    </div>
                ))}
                {loading && (
                    <div className="p-3 bg-purple-900/40 rounded-lg text-purple-300 text-sm animate-pulse">
                        The Queen is pondering... 🤔
                    </div>
                )}
                <div ref={chatEndRef} />
            </div>

            {/* Input */}
            <div className="p-3 border-t border-slate-700">
                <div className="flex gap-2">
                    <input
                        type="text"
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyPress={handleKeyPress}
                        placeholder="Ask The Queen..."
                        className="flex-1 bg-slate-900 border border-slate-600 rounded px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-purple-500 outline-none"
                        disabled={loading}
                    />
                    <button
                        onClick={sendMessage}
                        disabled={loading || !input.trim()}
                        className="px-4 py-2 bg-purple-700 hover:bg-purple-600 text-white rounded font-medium text-sm transition-colors disabled:opacity-50"
                    >
                        Ask
                    </button>
                </div>
            </div>
        </div>
    );
}
