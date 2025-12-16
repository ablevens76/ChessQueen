import { useState, useRef, useEffect } from 'react';
import axios from 'axios';

export default function OpeningChat({ openingName, openingMoves }) {
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const messagesEndRef = useRef(null);

    // Initialize with welcome message when opening changes
    useEffect(() => {
        if (openingName) {
            setMessages([{
                role: 'queen',
                text: `You've selected the ${openingName}. Ask me anything about this opening - its history, key ideas, common traps, or famous games!`
            }]);
        }
    }, [openingName]);

    // Auto-scroll
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    const sendMessage = async () => {
        if (!input.trim() || loading) return;

        const userMessage = input.trim();
        setInput('');
        setMessages(prev => [...prev, { role: 'user', text: userMessage }]);
        setLoading(true);

        try {
            // Use Queen chat with context about the opening
            const res = await axios.post('/api/chat/queen', {
                message: `[Discussing the ${openingName} opening: ${openingMoves}] ${userMessage}`,
                fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
                pgn: openingMoves,
                move_number: 0,
                total_moves: 0
            });

            setMessages(prev => [...prev, { role: 'queen', text: res.data.response }]);
        } catch (err) {
            console.error(err);
            setMessages(prev => [...prev, {
                role: 'queen',
                text: "I'm having trouble connecting. Try again in a moment."
            }]);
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
        <div className="h-full flex flex-col bg-slate-800 border-l border-slate-700">
            <div className="p-3 bg-gradient-to-r from-purple-900 to-slate-900 border-b border-slate-700">
                <h3 className="text-lg font-bold text-purple-300">💬 Discuss Opening</h3>
                <p className="text-xs text-slate-400 truncate">{openingName}</p>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-3">
                {messages.map((msg, idx) => (
                    <div
                        key={idx}
                        className={`p-3 rounded text-sm ${msg.role === 'queen'
                                ? 'bg-purple-900/50 text-purple-200'
                                : 'bg-slate-700 text-white ml-4'
                            }`}
                    >
                        {msg.text}
                    </div>
                ))}
                {loading && (
                    <div className="p-3 rounded text-sm bg-purple-900/30 text-purple-300">
                        <span className="animate-pulse">Thinking...</span>
                    </div>
                )}
                <div ref={messagesEndRef} />
            </div>

            <div className="p-3 border-t border-slate-700">
                <div className="flex gap-2">
                    <input
                        type="text"
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder="Ask about this opening..."
                        className="flex-1 p-2 bg-slate-900 border border-slate-600 rounded text-white placeholder-slate-500 text-sm"
                        disabled={loading}
                    />
                    <button
                        onClick={sendMessage}
                        disabled={loading || !input.trim()}
                        className="px-3 py-2 bg-purple-600 hover:bg-purple-500 disabled:bg-slate-600 rounded text-white text-sm"
                    >
                        Send
                    </button>
                </div>
            </div>
        </div>
    );
}
