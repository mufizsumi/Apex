import { useState } from 'react';
import { ArrowLeft, LogIn, Save } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { computeLevelFromXp, getTrackById, getVehicleById } from '../shared/catalog.ts';
import { useGameStore, type FullPlayerState } from '../store/gameStore.ts';
import { formatMs } from './LeaderboardScreen.tsx';

export function ProfileScreen() {
  const { setScreen, firebaseUser, playerState, setPlayerState } = useGameStore();
  const [username, setUsername] = useState(playerState?.profile.username ?? '');
  const [avatarUrl, setAvatarUrl] = useState(playerState?.profile.avatarUrl ?? '');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  if (!firebaseUser || !playerState) {
    return (
      <div className="min-h-screen w-full bg-[#090C11] text-slate-100 flex flex-col">
        <header className="flex items-center justify-between px-6 md:px-10 py-4 border-b border-white/10">
          <button
            onClick={() => setScreen('menu')}
            className="flex items-center gap-2 text-sm text-slate-400 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Menu
          </button>
          <h1 className="font-display text-lg font-bold text-white">Driver Profile</h1>
          <div className="w-20" />
        </header>

        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#10151F] border border-white/10 rounded-xl p-8 text-center space-y-4">
            <h2 className="font-display text-2xl font-bold text-white">Sign In Required</h2>
            <p className="text-sm text-slate-400">
              Sign in with Google or Email to track your career statistics, race history, wallet transactions, and progression.
            </p>
            <button
              onClick={() => setScreen('auth')}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              Sign In
            </button>
          </div>
        </div>
      </div>
    );
  }

  const { profile, statistics, balance, transactions, raceHistory } = playerState;
  const xpInfo = computeLevelFromXp(profile.xp);
  const xpPct = Math.min(100, Math.round((xpInfo.currentXp / Math.max(1, xpInfo.nextLevelXp)) * 100));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const res = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ username, avatarUrl }),
      });
      const data = (await res.json()) as { error?: string; profile?: FullPlayerState['profile'] };
      if (!res.ok) throw new Error(data.error || 'Update failed.');
      if (data.profile) {
        setPlayerState({ ...playerState, profile: data.profile });
      }
      setStatus('Profile updated.');
    } catch (err: unknown) {
      setStatus(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#090C11] text-slate-100 flex flex-col">
      <header className="flex items-center justify-between px-6 md:px-10 py-4 border-b border-white/10">
        <button
          onClick={() => setScreen('menu')}
          className="flex items-center gap-2 text-sm text-slate-400 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Menu
        </button>
        <h1 className="font-display text-lg font-bold text-white">Driver Profile</h1>
        <span className="font-mono-tabular text-sm font-semibold text-amber-400">
          {balance.toLocaleString()} CR
        </span>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto p-6 md:p-10 space-y-8">
        {/* Top Row: Driver Identity & XP + Stats */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleSave}
            className="bg-[#10151F] border border-white/10 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-4">
              {profile.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.username}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-full object-cover border border-white/20"
                />
              ) : (
                <div className="w-14 h-14 rounded-full bg-red-600/25 border border-red-500/40 flex items-center justify-center font-display text-lg font-bold text-red-300">
                  {profile.username.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div>
                <div className="font-display text-xl font-bold text-white">{profile.username}</div>
                <div className="text-xs text-slate-400 font-mono-tabular">
                  Level {profile.level} · {profile.xp.toLocaleString()} XP
                </div>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1 font-mono-tabular">
                <span>Next Level Progress</span>
                <span>{xpPct}%</span>
              </div>
              <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                <div className="h-full bg-cyan-500" style={{ width: `${xpPct}%` }} />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Driver Callsign</label>
              <input
                type="text"
                minLength={3}
                maxLength={20}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full bg-[#090C11] border border-white/15 rounded-lg px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Avatar URL (Optional)</label>
              <input
                type="url"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="https://..."
                className="w-full bg-[#090C11] border border-white/15 rounded-lg px-3 py-2 text-sm text-white"
              />
            </div>

            {status && <p className="text-xs text-emerald-400">{status}</p>}

            <button
              type="submit"
              disabled={saving}
              className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-white text-slate-900 font-semibold text-xs hover:bg-slate-200 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </form>

          <div className="lg:col-span-2 grid grid-cols-2 sm:grid-cols-3 gap-4">
            {[
              { label: 'Total Races', value: String(statistics.racesPlayed) },
              { label: 'Victories', value: String(statistics.racesWon) },
              { label: 'Losses', value: String(statistics.racesLost) },
              { label: 'Best Lap Time', value: formatMs(statistics.bestLapTime) },
              {
                label: 'Distance Driven',
                value: `${(statistics.totalDistance / 1000).toFixed(1)} km`,
              },
              {
                label: 'Total Rewards',
                value: `${statistics.totalRewards.toLocaleString()} CR`,
              },
            ].map((stat) => (
              <div
                key={stat.label}
                className="bg-[#10151F] border border-white/10 rounded-xl p-5 flex flex-col justify-between"
              >
                <span className="text-xs text-slate-400">{stat.label}</span>
                <span className="font-mono-tabular text-2xl font-bold text-white mt-3">
                  {stat.value}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Race History & Wallet Transactions */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[#10151F] border border-white/10 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-white">Recent Race History</h2>
            {raceHistory.length === 0 ? (
              <p className="text-sm text-slate-400">No races completed yet.</p>
            ) : (
              <div className="divide-y divide-white/5">
                {raceHistory.map((r) => (
                  <div key={r.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                    <div>
                      <div className="font-medium text-white">
                        P{r.finishingPosition} · {getTrackById(r.trackId).name}
                      </div>
                      <div className="text-xs text-slate-400 font-mono-tabular">
                        {getVehicleById(r.vehicleId).name} · Best {formatMs(r.bestLapTime)}
                      </div>
                    </div>
                    <div className="text-right font-mono-tabular">
                      <div className="text-emerald-400 font-semibold">+{r.reward} CR</div>
                      <div className="text-xs text-slate-400">{formatMs(r.finishTime)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[#10151F] border border-white/10 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-white">Credit Transactions</h2>
            {transactions.length === 0 ? (
              <p className="text-sm text-slate-400">No transactions yet.</p>
            ) : (
              <div className="divide-y divide-white/5">
                {transactions.map((t) => (
                  <div key={t.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                    <div>
                      <div className="text-slate-200">{t.description}</div>
                      <div className="text-xs text-slate-500">
                        {new Date(t.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                    <span
                      className={`font-mono-tabular font-semibold ${
                        t.amount >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {t.amount >= 0 ? `+${t.amount}` : t.amount} CR
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
