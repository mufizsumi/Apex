import { useEffect, useState } from 'react';
import { ArrowLeft, Trophy } from 'lucide-react';
import { useGameStore } from '../store/gameStore.ts';

interface LeaderboardRow {
  playerId: number;
  username: string;
  avatarUrl: string;
  level: number;
  xp: number;
  racesPlayed: number;
  racesWon: number;
  bestLapTime: number | null;
  totalDistance: number;
}

export function formatMs(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return '--:--.--';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function LeaderboardScreen() {
  const { setScreen } = useGameStore();
  const [sortBy, setSortBy] = useState<'wins' | 'xp' | 'best_lap'>('wins');
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetch(`/api/leaderboard?sort=${sortBy}`)
      .then(async (res) => {
        const data = (await res.json()) as { leaderboard?: LeaderboardRow[]; error?: string };
        if (!res.ok) throw new Error(data.error || 'Failed to load leaderboard.');
        return data.leaderboard ?? [];
      })
      .then((list) => {
        if (active) setRows(list);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Error loading leaderboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sortBy]);

  return (
    <div className="min-h-screen w-full bg-[#090C11] text-slate-100 flex flex-col">
      <header className="flex items-center justify-between gap-8 px-6 md:px-10 py-4 border-b border-white/10">
        <button
          onClick={() => setScreen('menu')}
          className="flex items-center gap-2 text-sm text-slate-400 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Menu
        </button>

        <h1 className="font-display text-lg font-bold tracking-wider text-white whitespace-nowrap">
          Global Leaderboard
        </h1>

        <div className="flex items-center gap-1 p-1 bg-[#111620] rounded-lg border border-white/10">
          {(
            [
              { id: 'wins', label: 'Wins' },
              { id: 'xp', label: 'XP' },
              { id: 'best_lap', label: 'Best Lap' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSortBy(opt.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                sortBy === opt.id ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto p-6 md:p-10">
        <div className="bg-[#10151F] border border-white/10 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-12 text-center text-sm text-slate-400">Loading rankings...</div>
          ) : error ? (
            <div className="p-8 text-center text-sm text-red-300">{error}</div>
          ) : rows.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Trophy className="w-8 h-8 text-amber-400 mx-auto" />
              <p className="text-sm text-slate-300 font-medium">No ranked race records yet.</p>
              <p className="text-xs text-slate-500">
                Sign in and complete a race to post the first official lap record.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/10 text-xs text-slate-400 font-medium">
                    <th className="py-3.5 px-5">Rank</th>
                    <th className="py-3.5 px-5">Driver</th>
                    <th className="py-3.5 px-5 text-right">Level</th>
                    <th className="py-3.5 px-5 text-right">Wins</th>
                    <th className="py-3.5 px-5 text-right">Best Lap</th>
                    <th className="py-3.5 px-5 text-right">Total XP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-sm">
                  {rows.map((r, idx) => (
                    <tr key={r.playerId} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-5 font-mono-tabular font-bold text-slate-300">
                        #{idx + 1}
                      </td>
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          {r.avatarUrl ? (
                            <img
                              src={r.avatarUrl}
                              alt={r.username}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover border border-white/15"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-red-600/25 border border-red-500/40 flex items-center justify-center font-display font-bold text-xs text-red-300">
                              {r.username.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <span className="font-medium text-white">{r.username}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono-tabular text-slate-300">
                        Lv.{r.level}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono-tabular text-emerald-400 font-semibold">
                        {r.racesWon}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono-tabular text-cyan-400">
                        {formatMs(r.bestLapTime)}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono-tabular text-amber-400">
                        {r.xp.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
