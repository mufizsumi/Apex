import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Camera, Flag, Pause, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react';
import type { DrivingInput } from '../game/physicsWorld.ts';
import {
  RaceViewport,
  type CameraMode,
  type RaceHudUpdate,
  type RaceViewportHandle,
  type RacerTelemetrySnapshot,
  type RemoteRacerState,
} from '../game/raceViewport.tsx';
import { authFetch } from '../lib/firebase.ts';
import { multiplayerManager } from '../lib/multiplayerClient.ts';
import type { RaceRoomStateType } from '../rooms/RaceState.ts';
import { getTrackById } from '../shared/catalog.ts';
import { useGameStore, type FullPlayerState } from '../store/gameStore.ts';
import { formatMs } from './LeaderboardScreen.tsx';
import { TrackMinimap } from './TrackMinimap.tsx';

export function RaceScreen() {
  const {
    setScreen,
    activeRace,
    selectedVehicleId,
    firebaseUser,
    playerState,
    setPlayerState,
    settings,
    updateSettings,
    getCustomizationForVehicle,
    startSoloRace,
  } = useGameStore();

  const trackId = activeRace?.trackId ?? 'city-circuit';
  const totalLaps = activeRace?.totalLaps ?? 3;
  const isMultiplayer = activeRace?.isMultiplayer ?? false;
  const localGridSlot = activeRace?.localGridSlot ?? 0;

  const [loadingScene, setLoadingScene] = useState(true);
  const [cameraMode, setCameraMode] = useState<CameraMode>(settings.defaultCamera);
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<RaceHudUpdate>({
    countdownText: '3',
    speedKmh: 0,
    currentLap: 1,
    totalLaps,
    position: 1,
    totalRacers: isMultiplayer ? 1 : 4,
    raceTimeMs: 0,
    currentLapTimeMs: 0,
    bestLapMs: null,
    isDrifting: false,
    racers: [],
  });

  const [raceResult, setRaceResult] = useState<{
    position: number;
    finishTimeMs: number;
    bestLapMs: number;
    lapsCompleted: number;
    distanceMeters: number;
    standings: RacerTelemetrySnapshot[];
    rewardCoins?: number;
    rewardXp?: number;
    isPersonalBest?: boolean;
  } | null>(null);

  const [isTouchDevice, setIsTouchDevice] = useState(false);
  useEffect(() => {
    const checkTouch = () => {
      setIsTouchDevice('ontouchstart' in window || window.innerWidth < 900);
    };
    checkTouch();
    window.addEventListener('resize', checkTouch);
    return () => window.removeEventListener('resize', checkTouch);
  }, []);

  const showMobileControls =
    settings.mobileControls === 'always' ||
    (settings.mobileControls === 'auto' && isTouchDevice);

  const mobileInputRef = useRef<DrivingInput>({
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
  });
  const steeringDragStartXRef = useRef<number | null>(null);
  const [steeringWheelAngle, setSteeringWheelAngle] = useState(0);
  const remoteRacersRef = useRef<Map<string, RemoteRacerState>>(new Map());
  const actionRef = useRef<RaceViewportHandle | null>(null);

  const handleSteeringPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    steeringDragStartXRef.current = event.clientX;
  };

  const handleSteeringPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const startX = steeringDragStartXRef.current;
    if (startX === null) return;

    const steer = Math.max(-1, Math.min(1, (startX - event.clientX) / 55));
    mobileInputRef.current.steer = steer;
    setSteeringWheelAngle(-steer * 135);
  };

  const handleSteeringPointerEnd = () => {
    steeringDragStartXRef.current = null;
    mobileInputRef.current.steer = 0;
    setSteeringWheelAngle(0);
  };

  useEffect(() => {
    if (cameraMode === 'cockpit') return;
    handleSteeringPointerEnd();
  }, [cameraMode]);

  const customization = useMemo(
    () => getCustomizationForVehicle(selectedVehicleId),
    [getCustomizationForVehicle, selectedVehicleId],
  );

  const playerName =
    playerState?.profile.username ||
    firebaseUser?.displayName ||
    'Driver';

  // Wire Colyseus multiplayer room state updates when in online race
  useEffect(() => {
    if (!isMultiplayer || !multiplayerManager.room) return;
    const room = multiplayerManager.room;

    const handleState = (st: RaceRoomStateType) => {
      const nextMap = new Map<string, RemoteRacerState>();
      st.racers?.forEach((r) => {
        if (r.sessionId === room.sessionId) {
          // If server persisted verified rewards, attach them to results modal
          if (st.phase === 'finished' && (r.rewardCoins > 0 || r.rewardXp > 0)) {
            setRaceResult((prev) =>
              prev
                ? {
                    ...prev,
                    rewardCoins: r.rewardCoins,
                    rewardXp: r.rewardXp,
                  }
                : prev,
            );
          }
          return;
        }
        nextMap.set(r.sessionId, {
          sessionId: r.sessionId,
          username: r.username,
          vehicleId: r.vehicleId,
          paintColor: r.paintColor,
          wheelColor: r.wheelColor,
          wheelStyle: r.wheelStyle,
          spoiler: r.spoiler,
          accessories: r.accessories,
          decal: r.decal,
          x: r.x,
          y: r.y,
          z: r.z,
          yaw: r.yaw,
          vx: r.vx,
          vz: r.vz,
          steerAngle: r.steerAngle,
          speedKmh: r.speedKmh,
          currentLap: r.currentLap,
          nextCheckpoint: r.nextCheckpoint,
          finished: r.finished,
          finishTimeMs: r.finishTimeMs,
          bestLapMs: r.bestLapMs,
          position: r.position,
        });
      });
      remoteRacersRef.current = nextMap;
    };

    room.onStateChange(handleState);
    if (room.state) handleState(room.state);

    return () => {
      room.onStateChange.remove(handleState);
    };
  }, [isMultiplayer]);

  const handleSendNetworkInput = useCallback(
    (payload: Parameters<NonNullable<Parameters<typeof RaceViewport>[0]['onSendNetworkInput']>>[0]) => {
      multiplayerManager.room?.send('telemetry', payload);
    },
    [],
  );

  const handleRaceFinished = useCallback(
    async (summary: {
      position: number;
      finishTimeMs: number;
      bestLapMs: number;
      lapsCompleted: number;
      distanceMeters: number;
      standings: RacerTelemetrySnapshot[];
    }) => {
      setRaceResult(summary);

      if (!isMultiplayer && firebaseUser) {
        try {
          const res = await authFetch('/api/races/solo-complete', {
            method: 'POST',
            body: JSON.stringify({
              trackId,
              vehicleId: selectedVehicleId,
              lapsCompleted: summary.lapsCompleted,
              finishingPosition: summary.position,
              finishTimeMs: summary.finishTimeMs,
              bestLapTimeMs: summary.bestLapMs,
              distanceMeters: summary.distanceMeters,
            }),
          });
          const data = (await res.json()) as {
            reward?: { coins: number; xp: number; isPersonalBest: boolean };
            playerState?: FullPlayerState;
          };
          if (res.ok && data.reward) {
            setRaceResult((prev) =>
              prev
                ? {
                    ...prev,
                    rewardCoins: data.reward!.coins,
                    rewardXp: data.reward!.xp,
                    isPersonalBest: data.reward!.isPersonalBest,
                  }
                : prev,
            );
            if (data.playerState) setPlayerState(data.playerState);
          }
        } catch {
          // ignore network hiccup on solo post
        }
      } else if (isMultiplayer && firebaseUser) {
        // Sync updated balance/XP after Colyseus server persists race results
        setTimeout(async () => {
          try {
            const res = await authFetch('/api/profile/sync', { method: 'POST', body: '{}' });
            if (res.ok) {
              const st = (await res.json()) as FullPlayerState;
              setPlayerState(st);
            }
          } catch {
            // ignore
          }
        }, 1200);
      }
    },
    [firebaseUser, isMultiplayer, selectedVehicleId, setPlayerState, trackId],
  );

  const handleExitRace = async () => {
    if (isMultiplayer) {
      await multiplayerManager.leave();
    }
    setScreen('menu');
  };

  const track = getTrackById(trackId);

  return (
    <div className="relative w-full h-screen overflow-hidden bg-[#090C11] text-slate-100 select-none">
      {/* Live 3D Race Canvas */}
      <div className="absolute inset-0 z-0">
        <RaceViewport
          trackId={trackId}
          vehicleId={selectedVehicleId}
          customization={customization}
          totalLaps={totalLaps}
          playerName={playerName}
          isMultiplayer={isMultiplayer}
          localGridSlot={localGridSlot}
          cameraMode={cameraMode}
          onCameraModeChange={setCameraMode}
          controlSensitivity={settings.controlSensitivity}
          graphicsQuality={settings.graphicsQuality}
          mobileInputRef={mobileInputRef}
          remoteRacersRef={remoteRacersRef}
          onSendNetworkInput={isMultiplayer ? handleSendNetworkInput : undefined}
          onHudUpdate={setHud}
          onRaceFinished={handleRaceFinished}
          onReady={() => setLoadingScene(false)}
          actionRef={actionRef}
        />
      </div>

      {/* Loading Backdrop while Rapier & Three.js initialize */}
      {loadingScene && (
        <div className="absolute inset-0 z-50 bg-[#090C11] flex flex-col items-center justify-center gap-3">
          <div className="font-display text-2xl font-bold tracking-wider text-white">
            APEX VELOCITY
          </div>
          <div className="text-xs text-slate-400 font-mono-tabular">
            Preparing {track.name} & Physics Engine...
          </div>
        </div>
      )}

      {/* Race HUD (Edges only — center sightline stays unobstructed) */}
      {!loadingScene && !raceResult && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-4 md:p-6">
          {/* Top Bar */}
          <div className="flex items-start justify-between gap-4">
            {/* Top-Left: Position, Lap, Timers */}
            <div className="bg-[#0B0F17]/88 border border-white/10 rounded-xl px-4 py-3 space-y-1.5 min-w-[210px]">
              <div className="flex items-baseline justify-between gap-4">
                <div className="font-display text-2xl font-bold text-white">
                  P{hud.position}
                  <span className="text-sm text-slate-400 font-normal">/{hud.totalRacers}</span>
                </div>
                <div className="font-mono-tabular text-sm font-semibold text-amber-400">
                  LAP {hud.currentLap}/{hud.totalLaps}
                </div>
              </div>
              <div className="flex justify-between text-xs font-mono-tabular text-slate-300">
                <span>RACE</span>
                <span>{formatMs(hud.raceTimeMs)}</span>
              </div>
              <div className="flex justify-between text-xs font-mono-tabular text-slate-400">
                <span>LAP</span>
                <span>{formatMs(hud.currentLapTimeMs)}</span>
              </div>
              {hud.bestLapMs && (
                <div className="flex justify-between text-xs font-mono-tabular text-cyan-400">
                  <span>BEST</span>
                  <span>{formatMs(hud.bestLapMs)}</span>
                </div>
              )}
            </div>

            {/* Top-Right: Minimap & Standings + Utility Controls */}
            <div className="flex flex-col items-end gap-2">
              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => actionRef.current?.cycleCamera()}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B0F17]/88 border border-white/10 text-xs font-medium text-slate-200 hover:text-white cursor-pointer"
                  title="Switch Camera (C)"
                >
                  <Camera className="w-3.5 h-3.5 text-cyan-400" />
                  <span className="capitalize">{cameraMode}</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings({ muted: !settings.muted })}
                  className="p-2 rounded-lg bg-[#0B0F17]/88 border border-white/10 text-slate-200 hover:text-white cursor-pointer"
                  title={settings.muted ? 'Unmute Audio' : 'Mute Audio'}
                  aria-label={settings.muted ? 'Unmute Audio' : 'Mute Audio'}
                >
                  {settings.muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => actionRef.current?.resetVehicle()}
                  className="p-2 rounded-lg bg-[#0B0F17]/88 border border-white/10 text-slate-200 hover:text-white cursor-pointer"
                  title="Reset Vehicle (R)"
                  aria-label="Reset Vehicle"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className="p-2 rounded-lg bg-[#0B0F17]/88 border border-white/10 text-slate-200 hover:text-white cursor-pointer"
                  title="Pause / Exit"
                  aria-label="Pause"
                >
                  <Pause className="w-4 h-4" />
                </button>
              </div>

              <div className="hidden sm:block bg-[#0B0F17]/88 border border-white/10 rounded-xl p-2">
                <TrackMinimap trackId={trackId} racers={hud.racers} size={132} />
                <div className="mt-1.5 space-y-0.5 text-[11px] font-mono-tabular">
                  {hud.racers.slice(0, 4).map((r) => (
                    <div
                      key={r.sessionId}
                      className={`flex justify-between gap-3 ${
                        r.isLocal ? 'text-red-400 font-bold' : 'text-slate-400'
                      }`}
                    >
                      <span className="truncate max-w-[90px]">
                        P{r.position} {r.username}
                      </span>
                      <span>L{r.currentLap}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Center Countdown Sequence */}
          {hud.countdownText && (
            <div className="mx-auto text-center">
              <div
                className={`font-display font-bold tracking-wider drop-shadow-lg ${
                  hud.countdownText === 'GO!'
                    ? 'text-6xl md:text-8xl text-emerald-400'
                    : 'text-7xl md:text-9xl text-white'
                }`}
              >
                {hud.countdownText}
              </div>
            </div>
          )}

          {/* Bottom Bar: Controls Hint / Mobile Touch Controls + Speedometer */}
          <div className="flex items-end justify-between gap-4">
            {cameraMode === 'cockpit' ? (
              <div className="pointer-events-auto flex flex-col items-center gap-1">
                <button
                  type="button"
                  aria-label="Steering wheel"
                  title="Drag left or right to steer"
                  onPointerDown={handleSteeringPointerDown}
                  onPointerMove={handleSteeringPointerMove}
                  onPointerUp={handleSteeringPointerEnd}
                  onPointerCancel={handleSteeringPointerEnd}
                  className="h-28 w-28 md:h-36 md:w-36 rounded-full touch-none cursor-grab active:cursor-grabbing"
                >
                  <svg
                    viewBox="0 0 100 100"
                    aria-hidden="true"
                    className="h-full w-full drop-shadow-lg"
                    style={{
                      transform: `rotate(${steeringWheelAngle}deg)`,
                      transition: 'transform 100ms ease-out',
                    }}
                  >
                    <circle
                      cx="50"
                      cy="50"
                      r="42"
                      fill="#0B0F17"
                      fillOpacity="0.88"
                      stroke="rgba(255,255,255,0.78)"
                      strokeWidth="8"
                    />
                    <circle cx="50" cy="50" r="8" fill="#334155" stroke="#cbd5e1" strokeWidth="2" />
                    <path
                      d="M50 43V12M44 55 25 73M56 55l19 18"
                      fill="none"
                      stroke="#cbd5e1"
                      strokeWidth="6"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
                <span className="text-[10px] font-semibold tracking-wider text-slate-300">
                  DRAG TO STEER
                </span>
              </div>
            ) : showMobileControls ? (
              <div className="pointer-events-auto flex items-center gap-3">
                <button
                  type="button"
                  aria-label="Steer Left"
                  onPointerDown={() => {
                    mobileInputRef.current.steer = 1;
                  }}
                  onPointerUp={() => {
                    if (mobileInputRef.current.steer > 0) mobileInputRef.current.steer = 0;
                  }}
                  onPointerLeave={() => {
                    if (mobileInputRef.current.steer > 0) mobileInputRef.current.steer = 0;
                  }}
                  onPointerCancel={() => {
                    if (mobileInputRef.current.steer > 0) mobileInputRef.current.steer = 0;
                  }}
                  className="w-16 h-16 rounded-xl bg-[#0B0F17]/90 border border-white/20 text-white font-display font-bold text-xl active:bg-red-600 touch-none"
                >
                  ◀
                </button>
                <button
                  type="button"
                  aria-label="Steer Right"
                  onPointerDown={() => {
                    mobileInputRef.current.steer = -1;
                  }}
                  onPointerUp={() => {
                    if (mobileInputRef.current.steer < 0) mobileInputRef.current.steer = 0;
                  }}
                  onPointerLeave={() => {
                    if (mobileInputRef.current.steer < 0) mobileInputRef.current.steer = 0;
                  }}
                  onPointerCancel={() => {
                    if (mobileInputRef.current.steer < 0) mobileInputRef.current.steer = 0;
                  }}
                  className="w-16 h-16 rounded-xl bg-[#0B0F17]/90 border border-white/20 text-white font-display font-bold text-xl active:bg-red-600 touch-none"
                >
                  ▶
                </button>
              </div>
            ) : (
              <div className="hidden md:flex items-center gap-3 text-xs text-slate-400 bg-[#0B0F17]/80 border border-white/10 rounded-lg px-3.5 py-2">
                <span>W/S Throttle & Brake</span>
                <span aria-hidden="true">·</span>
                <span>A/D Steer</span>
                <span aria-hidden="true">·</span>
                <span>Space Handbrake</span>
                <span aria-hidden="true">·</span>
                <span>C Camera</span>
                <span aria-hidden="true">·</span>
                <span>R Reset</span>
              </div>
            )}

            <div className="flex items-end gap-3 ml-auto">
              {showMobileControls && (
                <div className="pointer-events-auto flex items-center gap-2.5">
                  <button
                    type="button"
                    onPointerDown={() => {
                      mobileInputRef.current.handbrake = true;
                    }}
                    onPointerUp={() => {
                      mobileInputRef.current.handbrake = false;
                    }}
                    onPointerLeave={() => {
                      mobileInputRef.current.handbrake = false;
                    }}
                    onPointerCancel={() => {
                      mobileInputRef.current.handbrake = false;
                    }}
                    className="h-14 px-3.5 rounded-xl bg-[#0B0F17]/90 border border-amber-500/40 text-amber-300 text-xs font-bold active:bg-amber-600 touch-none"
                  >
                    DRIFT
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => {
                      mobileInputRef.current.brake = 1;
                    }}
                    onPointerUp={() => {
                      mobileInputRef.current.brake = 0;
                    }}
                    onPointerLeave={() => {
                      mobileInputRef.current.brake = 0;
                    }}
                    onPointerCancel={() => {
                      mobileInputRef.current.brake = 0;
                    }}
                    className="w-16 h-16 rounded-xl bg-[#0B0F17]/90 border border-white/20 text-red-300 text-xs font-bold active:bg-red-700 touch-none"
                  >
                    BRAKE
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => {
                      mobileInputRef.current.throttle = 1;
                    }}
                    onPointerUp={() => {
                      mobileInputRef.current.throttle = 0;
                    }}
                    onPointerLeave={() => {
                      mobileInputRef.current.throttle = 0;
                    }}
                    onPointerCancel={() => {
                      mobileInputRef.current.throttle = 0;
                    }}
                    className="w-20 h-20 rounded-xl bg-red-600/90 border border-red-400 text-white text-sm font-display font-bold active:bg-red-500 touch-none"
                  >
                    GAS
                  </button>
                </div>
              )}

              {/* Digital Speedometer */}
              <div className="bg-[#0B0F17]/90 border border-white/10 rounded-xl px-5 py-3 text-right min-w-[138px]">
                <div className="font-mono-tabular text-4xl font-bold text-white leading-none">
                  {hud.speedKmh}
                </div>
                <div className="flex items-center justify-end gap-2 mt-1 text-xs font-mono-tabular">
                  {hud.isDrifting && <span className="text-amber-400 font-bold">DRIFT</span>}
                  <span className="text-slate-400">KM/H</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {paused && !raceResult && (
        <div className="absolute inset-0 z-30 bg-[#090C11]/80 flex items-center justify-center p-6">
          <div className="max-w-sm w-full bg-[#111620] border border-white/15 rounded-xl p-6 space-y-4 text-center">
            <h2 className="font-display text-2xl font-bold text-white">Race Paused</h2>
            <p className="text-xs text-slate-400">
              {track.name} · {playerName}
            </p>
            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="w-full py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold text-sm cursor-pointer"
              >
                Resume Race
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  actionRef.current?.resetVehicle();
                }}
                className="w-full py-2.5 rounded-lg bg-[#18202D] text-slate-200 hover:text-white text-sm font-medium cursor-pointer"
              >
                Reset to Track
              </button>
              <button
                type="button"
                onClick={handleExitRace}
                className="w-full py-2.5 rounded-lg border border-white/15 text-slate-300 hover:text-white text-sm font-medium cursor-pointer"
              >
                Exit to Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Race Completion Results Overlay */}
      {raceResult && (
        <div className="absolute inset-0 z-40 bg-[#090C11]/88 flex items-center justify-center p-6">
          <div className="max-w-xl w-full bg-[#111620] border border-white/15 rounded-xl p-6 md:p-8 space-y-6">
            <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-amber-400 font-mono-tabular">
                  <Flag className="w-3.5 h-3.5" />
                  <span>CHECKERED FLAG · {track.name.toUpperCase()}</span>
                </div>
                <h2 className="font-display text-3xl font-bold text-white mt-1">
                  Finished P{raceResult.position}
                </h2>
              </div>
              <Trophy
                className={`w-10 h-10 ${
                  raceResult.position === 1 ? 'text-amber-400' : 'text-slate-500'
                }`}
              />
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="bg-[#090C11] border border-white/10 rounded-lg p-3">
                <div className="text-xs text-slate-400">Finish Time</div>
                <div className="font-mono-tabular text-base font-bold text-white mt-1">
                  {formatMs(raceResult.finishTimeMs)}
                </div>
              </div>
              <div className="bg-[#090C11] border border-white/10 rounded-lg p-3">
                <div className="text-xs text-slate-400">Best Lap</div>
                <div className="font-mono-tabular text-base font-bold text-cyan-400 mt-1">
                  {formatMs(raceResult.bestLapMs)}
                </div>
              </div>
              <div className="bg-[#090C11] border border-white/10 rounded-lg p-3">
                <div className="text-xs text-slate-400">Earned</div>
                <div className="font-mono-tabular text-base font-bold text-emerald-400 mt-1">
                  {raceResult.rewardCoins !== undefined
                    ? `+${raceResult.rewardCoins} CR`
                    : firebaseUser
                      ? 'Syncing...'
                      : 'Practice'}
                </div>
                {raceResult.rewardXp !== undefined && (
                  <div className="text-[11px] font-mono-tabular text-amber-400">
                    +{raceResult.rewardXp} XP
                  </div>
                )}
              </div>
            </div>

            <div className="border border-white/10 rounded-lg overflow-hidden divide-y divide-white/5">
              {raceResult.standings.map((s) => (
                <div
                  key={s.sessionId}
                  className={`flex items-center justify-between px-4 py-2.5 text-sm ${
                    s.isLocal ? 'bg-red-600/15 font-semibold text-white' : 'bg-[#0D121B] text-slate-300'
                  }`}
                >
                  <span>
                    P{s.position} · {s.username}
                  </span>
                  <span className="font-mono-tabular text-xs text-slate-400">
                    {s.finishTimeMs ? formatMs(s.finishTimeMs) : `Lap ${s.currentLap}`}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {!isMultiplayer && (
                <button
                  type="button"
                  onClick={() => {
                    setRaceResult(null);
                    setLoadingScene(true);
                    startSoloRace(trackId, totalLaps);
                  }}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold text-sm cursor-pointer"
                >
                  Play Again
                </button>
              )}
              <button
                type="button"
                onClick={handleExitRace}
                className="flex-1 py-2.5 px-4 rounded-lg bg-white text-slate-900 hover:bg-slate-200 font-semibold text-sm cursor-pointer"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
