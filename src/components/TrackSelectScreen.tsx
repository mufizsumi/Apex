import { ArrowLeft, Flag, Play } from 'lucide-react';
import { TRACK_CATALOG } from '../shared/catalog.ts';
import { useGameStore } from '../store/gameStore.ts';
import { TrackMinimap } from './TrackMinimap.tsx';

export function TrackSelectScreen() {
  const {
    setScreen,
    selectedTrackId,
    setSelectedTrackId,
    selectedLaps,
    setSelectedLaps,
    startSoloRace,
  } = useGameStore();

  const activeTrack = TRACK_CATALOG.find((t) => t.id === selectedTrackId) ?? TRACK_CATALOG[0];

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

        <h1 className="font-display text-lg font-bold tracking-wider text-white whitespace-nowrap shrink-0">
          Circuit Selection
        </h1>

        <button
          onClick={() => startSoloRace(activeTrack.id, selectedLaps)}
          className="flex items-center gap-2 px-5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          Start Race
        </button>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto p-6 md:p-10 flex flex-col gap-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {TRACK_CATALOG.map((track) => {
            const isSelected = track.id === selectedTrackId;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => {
                  setSelectedTrackId(track.id);
                  setSelectedLaps(track.lapsDefault);
                }}
                className={`text-left rounded-xl p-5 border transition-colors flex flex-col gap-4 cursor-pointer ${
                  isSelected
                    ? 'bg-[#151C28] border-red-500'
                    : 'bg-[#10151F] border-white/10 hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-400 font-mono-tabular mb-1">
                      {track.environmentType.toUpperCase()} · {(track.lengthMeters / 1000).toFixed(2)} KM
                    </div>
                    <h2 className="font-display text-xl font-bold text-white">{track.name}</h2>
                  </div>
                </div>

                <div className="flex items-center justify-center py-3 bg-[#090C11] rounded-lg border border-white/10">
                  <TrackMinimap
                    trackId={track.id}
                    size={168}
                    strokeColor={isSelected ? '#EF4444' : '#64748B'}
                  />
                </div>

                <p className="text-sm text-slate-400 leading-relaxed">{track.description}</p>
              </button>
            );
          })}
        </div>

        <section className="bg-[#10151F] border border-white/10 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="text-xs text-slate-400 font-mono-tabular">RACE CONFIGURATION</div>
            <h3 className="font-display text-xl font-bold text-white">{activeTrack.name}</h3>
            <p className="text-sm text-slate-400">
              Solo Grand Prix against 3 AI rivals · Ordered checkpoint validation enabled
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <div>
              <div className="text-xs text-slate-400 mb-2 flex items-center gap-1.5">
                <Flag className="w-3.5 h-3.5 text-amber-400" />
                <span>Race Distance (Laps)</span>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#090C11] rounded-lg border border-white/10">
                {[1, 2, 3, 4, 5].map((lap) => (
                  <button
                    key={lap}
                    type="button"
                    onClick={() => setSelectedLaps(lap)}
                    className={`px-3 py-1.5 text-xs font-mono-tabular font-semibold rounded-md transition-colors cursor-pointer ${
                      selectedLaps === lap
                        ? 'bg-red-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {lap}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => startSoloRace(activeTrack.id, selectedLaps)}
              className="flex items-center gap-2.5 px-7 py-3.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-display font-bold text-sm tracking-wide transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Launch Race
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
