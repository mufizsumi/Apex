import { Car, Globe, Paintbrush, Play, Settings, Trophy, User, LogOut, LogIn } from 'lucide-react';
import { logOut } from '../lib/firebase.ts';
import { ShowroomViewport } from '../game/showroomViewport.tsx';
import { getVehicleById } from '../shared/catalog.ts';
import { useGameStore } from '../store/gameStore.ts';

export function MainMenu() {
  const {
    setScreen,
    firebaseUser,
    playerState,
    selectedVehicleId,
    settings,
    getCustomizationForVehicle,
  } = useGameStore();

  const vehicle = getVehicleById(selectedVehicleId);
  const customization = getCustomizationForVehicle(selectedVehicleId);

  const handleLogout = async () => {
    await logOut();
    useGameStore.getState().setPlayerState(null);
  };

  return (
    <div className="relative w-full h-screen overflow-hidden bg-[#090C11]">
      {/* Live 3D Showroom Backdrop */}
      <div className="absolute inset-0 z-0">
        <ShowroomViewport
          vehicleId={selectedVehicleId}
          customization={customization}
          interactive={true}
          autoRotate={true}
          graphicsQuality={settings.graphicsQuality}
        />
      </div>

      {/* Measured contrast scrims leaving center vehicle completely unobstructed */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#090C11]/90 via-[#090C11]/30 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#090C11]/90 to-transparent" />

      {/* Top Navigation Bar (Strict 3-Zone Contract) */}
      <header className="relative z-10 flex items-center justify-between gap-8 px-6 md:px-10 py-5 border-b border-white/10 bg-[#090C11]/75">
        <span className="font-display text-xl font-bold tracking-wider text-white whitespace-nowrap shrink-0">
          APEX VELOCITY
        </span>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
          <button
            onClick={() => setScreen('garage')}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Garage
          </button>
          <button
            onClick={() => setScreen('customize')}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Customize
          </button>
          <button
            onClick={() => setScreen('leaderboard')}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Leaderboard
          </button>
          <button
            onClick={() => setScreen('profile')}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Profile
          </button>
          <button
            onClick={() => setScreen('settings')}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Settings
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {firebaseUser ? (
            <button
              onClick={handleLogout}
              className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-200 bg-[#141A24] border border-white/15 rounded-lg hover:bg-[#1E2634] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          ) : (
            <button
              onClick={() => setScreen('auth')}
              className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In
            </button>
          )}
        </div>
      </header>

      {/* Main Hero Command Rail (Left side, leaving center 3D car clear) */}
      <main className="relative z-10 h-[calc(100vh-76px)] flex flex-col justify-between p-6 md:p-10 max-w-xl">
        <div className="space-y-4 mt-4 md:mt-8">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono-tabular">
            <span>{playerState ? playerState.profile.username : 'Guest Driver'}</span>
            <span aria-hidden="true">·</span>
            <span>{playerState ? `Level ${playerState.profile.level}` : 'Practice License'}</span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-400">
              {playerState ? `${playerState.balance.toLocaleString()} CR` : '1,500 CR'}
            </span>
          </div>

          <h1 className="font-display text-4xl md:text-5xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
            Precision Arcade Motorsport
          </h1>

          <p className="text-sm md:text-base text-slate-300 max-w-md leading-relaxed">
            Real-time physics, three distinct racing circuits, and eight-player online lobbies.
          </p>

          {/* Primary Action */}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={() => setScreen('tracks')}
              className="flex items-center gap-2.5 px-6 py-3 rounded-lg bg-red-600 hover:bg-red-500 text-white font-display font-semibold text-sm tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Play Now
            </button>

            <button
              onClick={() => setScreen('multiplayer')}
              className="flex items-center gap-2.5 px-6 py-3 rounded-lg bg-[#141A24] hover:bg-[#1E2634] text-white border border-white/15 font-display font-semibold text-sm tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Globe className="w-4 h-4 text-cyan-400" />
              Multiplayer
            </button>
          </div>
        </div>

        {/* Secondary Navigation Grid + Active Vehicle Readout */}
        <div className="space-y-4 pb-2">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <button
              onClick={() => setScreen('garage')}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#111620]/90 border border-white/10 hover:border-white/25 text-left text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            >
              <Car className="w-4 h-4 text-red-400 shrink-0" />
              <span>Garage</span>
            </button>
            <button
              onClick={() => setScreen('customize')}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#111620]/90 border border-white/10 hover:border-white/25 text-left text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            >
              <Paintbrush className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Customize Vehicle</span>
            </button>
            <button
              onClick={() => setScreen('leaderboard')}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#111620]/90 border border-white/10 hover:border-white/25 text-left text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            >
              <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Leaderboard</span>
            </button>
            <button
              onClick={() => setScreen('profile')}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#111620]/90 border border-white/10 hover:border-white/25 text-left text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            >
              <User className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>Profile</span>
            </button>
            <button
              onClick={() => setScreen('settings')}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#111620]/90 border border-white/10 hover:border-white/25 text-left text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4 text-slate-400 shrink-0" />
              <span>Settings</span>
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-400 pt-2 border-t border-white/10">
            <span className="font-semibold text-white">{vehicle.name}</span>
            <span aria-hidden="true">·</span>
            <span>{vehicle.category} Class</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{vehicle.topSpeedKmh} km/h</span>
            <span aria-hidden="true">·</span>
            <span>Drag scene to inspect</span>
          </div>
        </div>
      </main>
    </div>
  );
}
