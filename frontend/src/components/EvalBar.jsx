import { useState, useEffect } from 'react';
import axios from 'axios';

export default function EvalBar({ fen, orientation = 'white' }) {
    const [evaluation, setEvaluation] = useState(0);
    const [evalText, setEvalText] = useState("0.00");
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!fen || fen === 'start') {
            setEvaluation(0);
            setEvalText("0.00");
            return;
        }

        const fetchEval = async () => {
            setLoading(true);
            try {
                const res = await axios.get(`/api/chat/analyze?fen=${encodeURIComponent(fen)}&depth=12`);
                if (res.data.eval_cp !== undefined) {
                    const cp = res.data.eval_cp;
                    setEvaluation(cp);

                    // Format evaluation text
                    if (Math.abs(cp) > 9000) {
                        setEvalText(cp > 0 ? "M" : "-M");
                    } else {
                        setEvalText((cp / 100).toFixed(2));
                    }
                }
            } catch (err) {
                console.error("Eval error:", err);
            } finally {
                setLoading(false);
            }
        };

        // Debounce to avoid too many requests during rapid navigation
        const timer = setTimeout(fetchEval, 200);
        return () => clearTimeout(timer);
    }, [fen]);

    // Calculate bar percentages (clamped to -500 to +500 cp for display)
    const clampedEval = Math.max(-500, Math.min(500, evaluation));
    const whitePercent = 50 + (clampedEval / 10); // 0-100%
    const blackPercent = 100 - whitePercent;

    // Flip if orientation is black
    const topPercent = orientation === 'white' ? blackPercent : whitePercent;
    const bottomPercent = orientation === 'white' ? whitePercent : blackPercent;
    const topColor = orientation === 'white' ? '#1e293b' : '#f1f5f9';
    const bottomColor = orientation === 'white' ? '#f1f5f9' : '#1e293b';

    return (
        <div className="flex flex-col items-center mr-2">
            {/* Eval Score */}
            <div className={`text-xs font-bold mb-1 ${evaluation >= 0 ? 'text-slate-200' : 'text-slate-400'}`}>
                {evaluation >= 0 ? '+' : ''}{evalText}
            </div>

            {/* Bar */}
            <div className="w-6 h-[448px] rounded overflow-hidden border border-slate-600 flex flex-col relative">
                {/* Top (Black if white orientation) */}
                <div
                    className="w-full transition-all duration-300 ease-out"
                    style={{
                        height: `${topPercent}%`,
                        backgroundColor: topColor
                    }}
                />
                {/* Bottom (White if white orientation) */}
                <div
                    className="w-full transition-all duration-300 ease-out"
                    style={{
                        height: `${bottomPercent}%`,
                        backgroundColor: bottomColor
                    }}
                />

                {/* Center line */}
                <div className="absolute top-1/2 left-0 right-0 h-px bg-slate-500" />

                {/* Loading indicator */}
                {loading && (
                    <div className="absolute inset-0 bg-slate-900/50 flex items-center justify-center">
                        <div className="w-2 h-2 bg-blue-400 rounded-full animate-pulse" />
                    </div>
                )}
            </div>
        </div>
    );
}
