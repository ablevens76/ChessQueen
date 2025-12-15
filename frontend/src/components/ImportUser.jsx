import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useGameStore } from '../state/store';

export default function ImportUser() {
    const [username, setUsername] = useState("Ablevens76");
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();
    const setCurrentUser = useGameStore((state) => state.setCurrentUser);

    const handleSync = async () => {
        setLoading(true);
        setCurrentUser(username);
        try {
            await axios.post(`/api/sync/${username}`);
            // Assuming background task starts, we go to game list
            // In a real app we might poll for status
            setTimeout(() => navigate('/games'), 1000);
        } catch (e) {
            alert("Error syncing: " + e.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="flex flex-col items-center justify-center h-full text-slate-200">
            <div className="bg-slate-800 p-8 rounded-xl shadow-lg border border-slate-700 w-96">
                <h2 className="text-2xl font-bold mb-6 text-emerald-400">Sync Chess.com</h2>
                <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-600 rounded p-3 mb-4 text-white focus:border-emerald-500 outline-none"
                    placeholder="Username"
                />
                <button
                    onClick={handleSync}
                    disabled={loading}
                    className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 rounded transition-colors disabled:opacity-50"
                >
                    {loading ? "Syncing..." : "Sync Games"}
                </button>
            </div>
        </div>
    );
}
