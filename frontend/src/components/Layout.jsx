import { Outlet, Link } from "react-router-dom";

export default function Layout() {
    return (
        <div className="flex h-screen bg-slate-900 text-white overflow-hidden">
            <aside className="w-64 bg-slate-800 border-r border-slate-700 flex flex-col">
                <div className="p-4 border-b border-slate-700 font-bold text-xl text-emerald-400">
                    Chess Queen
                </div>
                <nav className="flex-1 overflow-y-auto p-2">
                    <Link to="/" className="block p-3 hover:bg-slate-700 rounded mb-1">
                        Home / Import
                    </Link>
                    {/* Game History List will go here */}
                    <div className="mt-4 px-3 text-xs uppercase text-slate-500 font-semibold">Recent Games</div>
                    <div className="mt-2 text-sm text-slate-400 px-3">
                        No games loaded.
                    </div>
                </nav>
            </aside>
            <main className="flex-1 flex flex-col relative">
                <Outlet />
            </main>
        </div>
    );
}
