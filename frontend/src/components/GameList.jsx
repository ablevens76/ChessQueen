import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useGameStore } from '../state/store';

export default function GameList() {
    const [games, setGames] = useState([]);
    const [loading, setLoading] = useState(true);
    const navigate = useNavigate();
    const currentUser = useGameStore((state) => state.currentUser);

    useEffect(() => {
        fetchGames();
    }, []);

    const fetchGames = async () => {
        try {
            const res = await axios.get('/api/games');
            setGames(res.data);
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    const getResultDetails = (game) => {
        const isWhite = game.white_username.toLowerCase() === currentUser.toLowerCase();
        const myResult = isWhite ? game.white_result : game.black_result;
        const oppResult = isWhite ? game.black_result : game.white_result;

        let badge = { label: '?', color: 'bg-slate-500' };
        let text = "";

        if (myResult === 'win') {
            badge = { label: 'W', color: 'bg-emerald-600 text-white' };
            if (oppResult === 'checkmated') text = "Won by checkmate";
            else if (oppResult === 'resigned') text = "Won by resignation";
            else if (oppResult === 'timeout') text = "Won on time";
            else if (oppResult === 'abandoned') text = "Won by abandonment";
            else text = "Won";
        } else if (['agreed', 'repetition', 'stalemate', 'insufficient', 'timevsinsufficient', '50move'].includes(myResult)) {
            badge = { label: 'D', color: 'bg-slate-500 text-white' };
            text = `Draw(${myResult})`;
        } else {
            // Loss
            badge = { label: 'L', color: 'bg-red-600 text-white' };
            if (myResult === 'checkmated') text = "Checkmated";
            else if (myResult === 'resigned') text = "Resigned";
            else if (myResult === 'timeout') text = "Lost on time";
            else if (myResult === 'abandoned') text = "Abandoned";
            else text = "Lost";
        }
        return { badge, text };
    };

    if (loading) return <div className="p-8 text-slate-400">Loading games...</div>;

    return (
        <div className="p-8 h-full overflow-y-auto">
            <h2 className="text-2xl font-bold mb-6 text-emerald-400">Recent Games ({currentUser})</h2>
            <div className="grid gap-4">
                {games.map(game => {
                    const { badge, text } = getResultDetails(game);
                    return (
                        <div
                            key={game.id}
                            onClick={() => navigate(`/game/${game.id}`)}
                            className="bg-slate-800 p-4 rounded border border-slate-700 hover:border-emerald-500 cursor-pointer transition-colors flex items-center gap-4"
                        >
                            <div className={`w-10 h-10 rounded-lg flex items-center justify-center font-bold text-lg ${badge.color}`}>
                                {badge.label}
                            </div>
                            <div className="flex-1">
                                <div className="flex justify-between items-center mb-1">
                                    <div>
                                        <span className={`font-bold ${game.white_username.toLowerCase() === currentUser.toLowerCase() ? 'text-emerald-300' : 'text-white'}`}>{game.white_username}</span>
                                        <span className="text-slate-500 mx-2">vs</span>
                                        <span className={`font-bold ${game.black_username.toLowerCase() === currentUser.toLowerCase() ? 'text-emerald-300' : 'text-white'}`}>{game.black_username}</span>
                                    </div>
                                    <div className="text-sm text-slate-400">
                                        {new Date(game.date_played).toLocaleDateString()}
                                    </div>
                                </div>
                                <div className="text-sm text-slate-400">
                                    {text}
                                </div>
                            </div>
                        </div>
                    );
                })}
                {games.length === 0 && (
                    <div className="text-slate-500">No games found. Try syncing.</div>
                )}
            </div>
        </div>
    );
}
