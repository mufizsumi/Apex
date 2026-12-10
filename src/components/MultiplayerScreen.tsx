import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, Globe, Lock, Play, Plus, RefreshCw, Users } from 'lucide-react';
import { auth } from '../lib/firebase.ts';
import { multiplayerManager } from '../lib/multiplayerClient.ts';
import type { RaceRoomStateType, RacerStateType } from '../rooms/RaceState.ts';
import { TRACK_CATALOG, getTrackById, getVehicleById } from '../shared/catalog.ts';
import { useGameStore } from '../store/gameStore.ts';

interface PublicRoomSummary {
  roomId: string;
  roomCode: string;
  roomName: string;
  trackId: string;
  totalLaps: number;
  clients: number;
  maxClients: number;
}

export function MultiplayerScreen() {
  const {
    setScreen,
    firebaseUser,
    playerState,
    selectedVehicleId,
    setSelectedVehicleId,
    getCustomizationForVehicle,
    startMultiplayerRace,
  } = useGameStore();

  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [createTrackId, setCreateTrackId] = useState<'city-circuit' | 'desert-highway' | 'mountain-pass'>('city-circuit');
  const [createRoomName, setCreateRoomName] = useState('Apex Grand Prix');
  const [createPrivate, setCreatePrivate] = useState(false);
  const [createLaps, setCreateLaps] = useState(3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Connected lobby state
  const [inLobby, setInLobby] = useState(false);
  const [roomCode, setRoomCode] = useState('');
  const [roomName, setRoomName] = useState('');
  const [roomTrackId, setRoomTrackId] = useState<'city-circuit' | 'desert-highway' | 'mountain-pass'>('city-circuit');
  const [roomTotalLaps, setRoomTotalLaps] = useState(3);
  const [isPrivateRoom, setIsPrivateRoom] = useState(false);
  const [hostSessionId, setHostSessionId] = useState('');
  const [mySessionId, setMySessionId] = useState('');
  const [racers, setRacers] = useState<RacerStateType[]>([]);

  const fetchRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const res = await fetch('/api/rooms');
      const data = (await res.json()) as { rooms?: PublicRoomSummary[] };
      setPublicRooms(data.rooms ?? []);
    } catch {
      // ignore transient error
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    void fetchRooms();
    const interval = window.setInterval(() => {
      if (!inLobby) void fetchRooms();
    }, 5000);
    return () => clearInterval(interval);
  }, [fetchRooms, inLobby]);

  const buildJoinParams = async () => {
    let token: string | undefined;
    if (firebaseUser) {
      token = await auth.currentUser?.getIdToken();
    }
    const custom = getCustomizationForVehicle(selectedVehicleId);
    const username =
      playerState?.profile.username ||
      firebaseUser?.displayName ||
      `Driver_${Math.floor(100 + Math.random() * 900)}`;
    return {
      token,
      username,
      vehicleId: selectedVehicleId,
      ...custom,
      trackId: createTrackId,
      roomName: createRoomName.trim() || 'Apex Grand Prix',
      isPrivate: createPrivate,
      totalLaps: createLaps,
    };
  };

  const attachRoomListeners = (room: NonNullable<typeof multiplayerManager.room>) => {
    setInLobby(true);
    setMySessionId(room.sessionId);

    const syncState = (st: RaceRoomStateType) => {
      setRoomCode(st.roomCode);
      setRoomName(st.roomName);
      setRoomTrackId(getTrackById(st.trackId).id);
      setRoomTotalLaps(st.totalLaps);
      setIsPrivateRoom(st.isPrivate);
      setHostSessionId(st.hostSessionId);
      const list = multiplayerManager.extractRacers(st);
      setRacers(list);

      if (st.phase === 'racing') {
        const me = list.find((r) => r.sessionId === room.sessionId);
        startMultiplayerRace({
          trackId: getTrackById(st.trackId).id,
          totalLaps: st.totalLaps,
          isMultiplayer: true,
          localGridSlot: me?.gridSlot ?? 0,
        });
      }
    };

    room.onStateChange((st) => syncState(st));
    room.onMessage('error_notice', (payload: { message?: string }) => {
      if (payload?.message) setError(payload.message);
    });
    room.onLeave(() => {
      setInLobby(false);
    });
    if (room.state) {
      syncState(room.state);
    }
  };

  const handleQuickMatch = async () => {
    setBusy(true);
    setError(null);
    try {
      const params = await buildJoinParams();
      const room = await multiplayerManager.quickMatch(params);
      attachRoomListeners(room);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Quick match failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const params = await buildJoinParams();
      const room = await multiplayerManager.createRoom(params);
      attachRoomListeners(room);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to create room.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoomId = async (roomId: string) => {
    setBusy(true);
    setError(null);
    try {
      const params = await buildJoinParams();
      const room = await multiplayerManager.joinById(roomId, params);
      attachRoomListeners(room);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to join room.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinCode.trim().toUpperCase();
    if (clean.length < 4) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/rooms/by-code/${encodeURIComponent(clean)}`);
      const data = (await res.json()) as { roomId?: string; error?: string };
      if (!res.ok || !data.roomId) {
        throw new Error(data.error || 'Room not found.');
      }
      await handleJoinRoomId(data.roomId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to join by code.');
      setBusy(false);
    }
  };

  const handleLeaveLobby = async () => {
    await multiplayerManager.leave();
    setInLobby(false);
    setRacers([]);
    void fetchRooms();
  };

  const handleToggleReady = () => {
    multiplayerManager.room?.send('ready', {});
  };

  const handleStartRace = () => {
    multiplayerManager.room?.send('start_race', {});
  };

  const handleChangeLobbyVehicle = (vehicleId: string) => {
    setSelectedVehicleId(vehicleId);
    const custom = getCustomizationForVehicle(vehicleId);
    multiplayerManager.room?.send('update_loadout', {
      vehicleId,
      ...custom,
    });
  };

  const ownedVehicles = playerState?.ownedVehicles ?? ['apex-gt'];
  const myRacer = racers.find((r) => r.sessionId === mySessionId);
  const isHost = mySessionId === hostSessionId;

  return (
    <div className="min-h-screen w-full bg-[#090C11] text-slate-100 flex flex-col">
      <header className="flex items-center justify-between px-6 md:px-10 py-4 border-b border-white/10">
        <button
          onClick={async () => {
            if (inLobby) await handleLeaveLobby();
            setScreen('menu');
          }}
          className="flex items-center gap-2 text-sm text-slate-400 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Menu
        </button>

        <h1 className="font-display text-lg font-bold tracking-wider text-white">
          Online Multiplayer
        </h1>

        <button
          type="button"
          disabled={busy || inLobby}
          onClick={handleQuickMatch}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5" />
          Quick Match
        </button>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto p-6 md:p-10 space-y-6">
        {error && (
          <div className="p-3.5 rounded-lg bg-red-950/60 border border-red-500/40 text-xs text-red-200">
            {error}
          </div>
        )}

        {inLobby ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Connected Drivers List */}
            <div className="lg:col-span-2 bg-[#10151F] border border-white/10 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-400 font-mono-tabular">
                    {isPrivateRoom ? (
                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                    ) : (
                      <Globe className="w-3.5 h-3.5 text-cyan-400" />
                    )}
                    <span>{isPrivateRoom ? 'PRIVATE ROOM' : 'PUBLIC ROOM'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{getTrackById(roomTrackId).name}</span>
                    <span aria-hidden="true">·</span>
                    <span>{roomTotalLaps} Laps</span>
                  </div>
                  <h2 className="font-display text-2xl font-bold text-white mt-1">{roomName}</h2>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular text-sm font-bold tracking-widest bg-[#090C11] border border-white/15 px-3 py-1.5 rounded-lg text-amber-400">
                    {roomCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(roomCode);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 1500);
                    }}
                    className="p-2 rounded-lg bg-[#151C28] border border-white/15 text-slate-300 hover:text-white cursor-pointer"
                    aria-label="Copy room code"
                  >
                    {copiedCode ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Connected Racers</span>
                  <span className="font-mono-tabular">{racers.length} / 8</span>
                </div>

                <div className="divide-y divide-white/5 border border-white/10 rounded-lg overflow-hidden">
                  {racers.map((r, idx) => (
                    <div
                      key={r.sessionId}
                      className="flex items-center justify-between px-4 py-3 bg-[#0D121B]"
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-mono-tabular text-xs text-slate-500 w-5">
                          #{idx + 1}
                        </span>
                        <span
                          className="w-3 h-3 rounded-full border border-white/25"
                          style={{ backgroundColor: r.paintColor }}
                        />
                        <div>
                          <div className="text-sm font-semibold text-white">
                            {r.username}
                            {r.sessionId === hostSessionId && (
                              <span className="ml-2 text-xs text-amber-400 font-normal">Host</span>
                            )}
                            {r.sessionId === mySessionId && (
                              <span className="ml-2 text-xs text-cyan-400 font-normal">You</span>
                            )}
                          </div>
                          <div className="text-xs text-slate-400">
                            {getVehicleById(r.vehicleId).name}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`text-xs font-semibold ${
                          r.ready ? 'text-emerald-400' : 'text-slate-500'
                        }`}
                      >
                        {r.ready ? 'Ready' : 'Waiting'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: Vehicle Select & Lobby Controls */}
            <div className="bg-[#10151F] border border-white/10 rounded-xl p-6 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <h3 className="font-display text-lg font-bold text-white">Your Vehicle</h3>
                <div className="space-y-2">
                  {ownedVehicles.map((vid) => {
                    const spec = getVehicleById(vid);
                    const active = selectedVehicleId === vid;
                    return (
                      <button
                        key={vid}
                        type="button"
                        onClick={() => handleChangeLobbyVehicle(vid)}
                        className={`w-full text-left px-3.5 py-2.5 rounded-lg border text-sm transition-colors cursor-pointer ${
                          active
                            ? 'bg-red-600/20 border-red-500 text-white'
                            : 'bg-[#090C11] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <div className="font-semibold">{spec.name}</div>
                        <div className="text-xs text-slate-400 font-mono-tabular">
                          {spec.category} · {spec.topSpeedKmh} km/h
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={handleToggleReady}
                  className={`w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                    myRacer?.ready
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'bg-white text-slate-900 hover:bg-slate-200'
                  }`}
                >
                  {myRacer?.ready ? 'Ready (Click to Cancel)' : 'Ready Up'}
                </button>

                {isHost && (
                  <button
                    type="button"
                    onClick={handleStartRace}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Start Race Now
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleLeaveLobby}
                  className="w-full py-2 px-4 rounded-lg bg-[#161C28] border border-white/15 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                >
                  Leave Lobby
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left: Public Rooms Browser + Join by Code */}
            <div className="lg:col-span-2 space-y-6">
              <form
                onSubmit={handleJoinByCode}
                className="bg-[#10151F] border border-white/10 rounded-xl p-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
              >
                <div className="flex-1">
                  <label className="block text-xs text-slate-400 mb-1">Join Private Room by Code</label>
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="Enter 6-character code (e.g. X7K9P2)"
                    maxLength={8}
                    className="w-full bg-[#090C11] border border-white/15 rounded-lg px-3.5 py-2 text-sm font-mono-tabular uppercase text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || joinCode.trim().length < 4}
                  className="sm:mt-5 px-5 py-2.5 rounded-lg bg-white text-slate-900 text-xs font-semibold hover:bg-slate-200 disabled:opacity-50 cursor-pointer"
                >
                  Join Code
                </button>
              </form>

              <div className="bg-[#10151F] border border-white/10 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-white">Active Public Rooms</h2>
                  <button
                    type="button"
                    onClick={() => void fetchRooms()}
                    className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>

                {publicRooms.length === 0 ? (
                  <div className="py-10 text-center space-y-2 border border-dashed border-white/10 rounded-lg">
                    <Users className="w-7 h-7 text-slate-500 mx-auto" />
                    <p className="text-sm text-slate-300">No open public rooms right now.</p>
                    <p className="text-xs text-slate-500">
                      Click Quick Match or create a new room to host up to 8 players.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-white/5 border border-white/10 rounded-lg overflow-hidden">
                    {publicRooms.map((rm) => (
                      <div
                        key={rm.roomId}
                        className="flex items-center justify-between gap-4 px-4 py-3.5 bg-[#0D121B]"
                      >
                        <div>
                          <div className="font-semibold text-sm text-white">{rm.roomName}</div>
                          <div className="text-xs text-slate-400 font-mono-tabular">
                            {getTrackById(rm.trackId).name} · {rm.totalLaps} Laps · Code {rm.roomCode}
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="font-mono-tabular text-xs text-slate-300">
                            {rm.clients} / {rm.maxClients}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleJoinRoomId(rm.roomId)}
                            className="px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
                          >
                            Join
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Create Race Room */}
            <form
              onSubmit={handleCreateRoom}
              className="bg-[#10151F] border border-white/10 rounded-xl p-6 space-y-4 h-fit"
            >
              <h2 className="font-display text-lg font-bold text-white">Create Race Room</h2>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Room Name</label>
                <input
                  type="text"
                  required
                  maxLength={32}
                  value={createRoomName}
                  onChange={(e) => setCreateRoomName(e.target.value)}
                  className="w-full bg-[#090C11] border border-white/15 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Circuit</label>
                <select
                  value={createTrackId}
                  onChange={(e) =>
                    setCreateTrackId(e.target.value as 'city-circuit' | 'desert-highway' | 'mountain-pass')
                  }
                  className="w-full bg-[#090C11] border border-white/15 rounded-lg px-3 py-2 text-sm text-white"
                >
                  {TRACK_CATALOG.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Laps</label>
                <div className="flex items-center gap-1 p-1 bg-[#090C11] rounded-lg border border-white/10">
                  {[1, 2, 3, 4, 5].map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setCreateLaps(l)}
                      className={`flex-1 py-1.5 text-xs font-mono-tabular font-semibold rounded cursor-pointer ${
                        createLaps === l ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between py-2 cursor-pointer">
                <span className="text-xs text-slate-300">Private Match (Code Only)</span>
                <input
                  type="checkbox"
                  checked={createPrivate}
                  onChange={(e) => setCreatePrivate(e.target.checked)}
                  className="w-4 h-4 accent-red-500"
                />
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {busy ? 'Creating...' : 'Create & Open Lobby'}
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
