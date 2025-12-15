import React from 'react';

export default function MoveList({ history, currentMoveIndex, bookBreakIndex = -1, onJumpToMove }) {
    // history is now array of { san: string, index: number } or just strings
    // Normalize to always have san
    const moves = history.map((h, i) => typeof h === 'string' ? { san: h, index: i } : h);

    // Group into pairs (White, Black)
    const rows = [];
    for (let i = 0; i < moves.length; i += 2) {
        rows.push({
            moveNumber: Math.floor(i / 2) + 1,
            whiteIndex: i,
            blackIndex: i + 1,
            white: moves[i],
            black: moves[i + 1]
        });
    }

    const getMoveStyle = (moveIdx) => {
        const isCurrentMove = currentMoveIndex === moveIdx;
        const isBookBreak = bookBreakIndex !== -1 && moveIdx === bookBreakIndex;
        const isOffBook = bookBreakIndex !== -1 && moveIdx >= bookBreakIndex;

        let classes = 'p-1 px-2 cursor-pointer hover:bg-slate-600 rounded transition-colors ';

        if (isCurrentMove) {
            classes += 'bg-emerald-700 text-white font-bold ';
        } else if (isBookBreak) {
            classes += 'bg-amber-700 text-amber-100 font-semibold ';
        } else if (isOffBook) {
            classes += 'text-amber-400 ';
        }

        return classes;
    };

    return (
        <div className="h-full flex flex-col bg-slate-800 border-l border-slate-700">
            <div className="p-3 bg-slate-900 border-b border-slate-700 font-bold text-slate-300">
                Moves ({moves.length})
                {bookBreakIndex !== -1 && (
                    <span className="ml-2 text-xs text-amber-400">
                        📖 Book: {bookBreakIndex} moves
                    </span>
                )}
            </div>
            <div className="flex-1 overflow-y-auto p-2 font-mono text-sm">
                <table className="w-full text-slate-300">
                    <tbody>
                        {rows.map((row) => (
                            <tr key={row.moveNumber} className="hover:bg-slate-700/50">
                                <td className="p-1 px-2 text-slate-500 w-8">{row.moveNumber}.</td>
                                <td
                                    className={getMoveStyle(row.whiteIndex)}
                                    onClick={() => onJumpToMove(row.whiteIndex)}
                                    title={row.whiteIndex === bookBreakIndex ? "📕 First move off book!" : ""}
                                >
                                    {row.white?.san}
                                    {row.whiteIndex === bookBreakIndex && " 📕"}
                                </td>
                                <td
                                    className={getMoveStyle(row.blackIndex)}
                                    onClick={() => row.black && onJumpToMove(row.blackIndex)}
                                    title={row.blackIndex === bookBreakIndex ? "📕 First move off book!" : ""}
                                >
                                    {row.black?.san}
                                    {row.blackIndex === bookBreakIndex && " 📕"}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {moves.length === 0 && (
                    <div className="text-slate-500 text-center py-4">No moves</div>
                )}
            </div>
        </div>
    );
}
