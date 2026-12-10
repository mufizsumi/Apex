import { ArrowLeft, Maximize2, Volume2, VolumeX } from 'lucide-react';
import { useGameStore } from '../store/gameStore.ts';

export function SettingsScreen() {
  const { setScreen, settings, updateSettings } = useGameStore();

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be restricted inside embedded iframes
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
        <h1 className="font-display text-lg font-bold text-white">Game Settings</h1>
        <div className="w-24" />
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto p-6 md:p-10 space-y-6">
        {/* Audio Settings */}
        <section className="bg-[#10151F] border border-white/10 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-white">Sound & Music</h2>
            <button
              type="button"
              onClick={() => updateSettings({ muted: !settings.muted })}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                settings.muted
                  ? 'bg-red-950/60 border-red-500/40 text-red-200'
                  : 'bg-[#151C28] border-white/15 text-slate-200'
              }`}
            >
              {settings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              {settings.muted ? 'Muted' : 'Audio Enabled'}
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-2">
                <span>Engine & SFX Volume</span>
                <span className="font-mono-tabular">{Math.round(settings.sfxVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.sfxVolume}
                onChange={(e) => updateSettings({ sfxVolume: Number(e.target.value) })}
                className="w-full accent-red-500 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-2">
                <span>Race Music Volume</span>
                <span className="font-mono-tabular">{Math.round(settings.musicVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.musicVolume}
                onChange={(e) => updateSettings({ musicVolume: Number(e.target.value) })}
                className="w-full accent-red-500 cursor-pointer"
              />
            </div>
          </div>
        </section>

        {/* Graphics & Display */}
        <section className="bg-[#10151F] border border-white/10 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-white">Graphics & Display</h2>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-[#151C28] border border-white/15 text-xs font-semibold text-slate-200 hover:text-white cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Toggle Fullscreen
            </button>
          </div>

          <div>
            <div className="text-xs text-slate-400 mb-2">Graphics Quality</div>
            <div className="grid grid-cols-3 gap-2">
              {(['low', 'medium', 'high'] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => updateSettings({ graphicsQuality: q })}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold capitalize border cursor-pointer ${
                    settings.graphicsQuality === q
                      ? 'bg-red-600 border-red-500 text-white'
                      : 'bg-[#090C11] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400 mb-2">Default Driving Camera</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'chase', label: 'Chase Cam' },
                  { id: 'hood', label: 'Hood Cam' },
                  { id: 'cockpit', label: 'Cockpit Cam' },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => updateSettings({ defaultCamera: c.id })}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold border cursor-pointer ${
                    settings.defaultCamera === c.id
                      ? 'bg-red-600 border-red-500 text-white'
                      : 'bg-[#090C11] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Controls */}
        <section className="bg-[#10151F] border border-white/10 rounded-xl p-6 space-y-5">
          <h2 className="font-display text-lg font-bold text-white">Driving Controls</h2>

          <div>
            <div className="flex justify-between text-xs text-slate-300 mb-2">
              <span>Steering Sensitivity</span>
              <span className="font-mono-tabular">{settings.controlSensitivity.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.6}
              max={1.5}
              step={0.05}
              value={settings.controlSensitivity}
              onChange={(e) => updateSettings({ controlSensitivity: Number(e.target.value) })}
              className="w-full accent-red-500 cursor-pointer"
            />
          </div>

          <div>
            <div className="text-xs text-slate-400 mb-2">Mobile Touch Controls</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'auto', label: 'Auto Detect' },
                  { id: 'always', label: 'Always Show' },
                  { id: 'off', label: 'Hidden' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => updateSettings({ mobileControls: m.id })}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold border cursor-pointer ${
                    settings.mobileControls === m.id
                      ? 'bg-red-600 border-red-500 text-white'
                      : 'bg-[#090C11] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
