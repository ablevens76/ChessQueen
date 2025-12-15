import { useState, useEffect, useRef } from 'react';

const CLASSIFICATION_COLORS = {
    brilliant: 'text-cyan-400 bg-cyan-900/30',
    great: 'text-emerald-400 bg-emerald-900/30',
    good: 'text-slate-300 bg-slate-700/30',
    inaccuracy: 'text-yellow-400 bg-yellow-900/30',
    mistake: 'text-orange-400 bg-orange-900/30',
    blunder: 'text-red-400 bg-red-900/30',
};

export default function GameReviewPanel({
    analysis,
    currentMoveIndex,
    onMoveClick,
    isPlaying,
    onPlayPause,
    isLoading
}) {
    const panelRef = useRef(null);

    // Auto-scroll to current move
    useEffect(() => {
        if (panelRef.current && analysis.length > 0) {
            const currentItem = panelRef.current.querySelector(`[data-move="${currentMoveIndex}"]`);
            if (currentItem) {
                currentItem.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        }
    }, [currentMoveIndex, analysis]);

    if (isLoading) {
        return (
            <div className="h-full flex flex-col bg-slate-800 border-l border-slate-700">
                <div className="p-3 bg-gradient-to-r from-indigo-900 to-slate-900 border-b border-slate-700">
                    <h3 className="text-lg font-bold text-indigo-300">🎬 Game Review</h3>
                </div>
                <div className="flex-1 flex items-center justify-center">
                    <div className="text-center">
                        <div className="animate-spin w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full mx-auto mb-4"></div>
                        <p className="text-slate-400">Analyzing game...</p>
                        <p className="text-slate-500 text-sm">This may take a moment</p>
                    </div>
                </div>
            </div>
        );
    }

    if (!analysis || analysis.length === 0) {
        return (
            <div className="h-full flex flex-col bg-slate-800 border-l border-slate-700">
                <div className="p-3 bg-gradient-to-r from-indigo-900 to-slate-900 border-b border-slate-700">
                    <h3 className="text-lg font-bold text-indigo-300">🎬 Game Review</h3>
                </div>
                <div className="flex-1 flex items-center justify-center">
                    <p className="text-slate-500">Click "Analyze Game" to start review</p>
                </div>
            </div>
        );
    }

    // Calculate game summary
    const summary = {
        brilliant: analysis.filter(m => m.classification === 'brilliant').length,
        great: analysis.filter(m => m.classification === 'great').length,
        good: analysis.filter(m => m.classification === 'good').length,
        inaccuracy: analysis.filter(m => m.classification === 'inaccuracy').length,
        mistake: analysis.filter(m => m.classification === 'mistake').length,
        blunder: analysis.filter(m => m.classification === 'blunder').length,
    };

    return (
        <div className="h-full flex flex-col bg-slate-800 border-l border-slate-700">
            {/* Header */}
            <div className="p-3 bg-gradient-to-r from-indigo-900 to-slate-900 border-b border-slate-700">
                <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold text-indigo-300">🎬 Game Review</h3>
                    <button
                        onClick={onPlayPause}
                        className={`px-3 py-1 rounded font-bold text-sm transition-colors ${isPlaying
                                ? 'bg-red-600 hover:bg-red-500 text-white'
                                : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                            }`}
                    >
                        {isPlaying ? '⏸ Pause' : '▶ Play'}
                    </button>
                </div>

                {/* Summary badges */}
                <div className="flex flex-wrap gap-1 mt-2 text-xs">
                    {summary.brilliant > 0 && <span className="px-2 py-0.5 rounded bg-cyan-900/50 text-cyan-300">💡{summary.brilliant}</span>}
                    {summary.great > 0 && <span className="px-2 py-0.5 rounded bg-emerald-900/50 text-emerald-300">✨{summary.great}</span>}
                    {summary.inaccuracy > 0 && <span className="px-2 py-0.5 rounded bg-yellow-900/50 text-yellow-300">?!{summary.inaccuracy}</span>}
                    {summary.mistake > 0 && <span className="px-2 py-0.5 rounded bg-orange-900/50 text-orange-300">?{summary.mistake}</span>}
                    {summary.blunder > 0 && <span className="px-2 py-0.5 rounded bg-red-900/50 text-red-300">??{summary.blunder}</span>}
                </div>
            </div>

            {/* Move list with commentary */}
            <div ref={panelRef} className="flex-1 overflow-y-auto p-2">
                {analysis.map((move, idx) => {
                    const isCurrentMove = currentMoveIndex === move.move_index;
                    const colorClass = CLASSIFICATION_COLORS[move.classification] || '';

                    return (
                        <div
                            key={idx}
                            data-move={move.move_index}
                            onClick={() => onMoveClick(move.move_index)}
                            className={`p-2 mb-2 rounded cursor-pointer transition-all ${isCurrentMove
                                    ? 'ring-2 ring-indigo-500 bg-slate-700'
                                    : 'hover:bg-slate-700/50'
                                } ${colorClass}`}
                        >
                            <div className="flex items-center gap-2 mb-1">
                                <span className="text-slate-500 text-xs w-8">
                                    {Math.floor(move.move_index / 2) + 1}.{move.is_white ? '' : '..'}
                                </span>
                                <span className="font-bold">{move.emoji} {move.move}</span>
                                <span className="text-xs text-slate-500">
                                    {move.eval_after > 0 ? '+' : ''}{(move.eval_after / 100).toFixed(1)}
                                </span>
                            </div>
                            <p className="text-sm text-slate-300 leading-tight">
                                {move.commentary}
                            </p>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
