import { Room, type Client } from '@colyseus/core';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getFullPlayerState, getOrCreateProfile, recordVerifiedRaceResults } from '../db/queries.ts';
import { getTrackById, getVehicleById } from '../shared/catalog.ts';
import { RaceRoomState, RacerState, type RaceRoomStateType, type RacerStateType } from './RaceState.ts';

export interface RaceRoomJoinOptions {
  token?: string;
  username?: string;
  vehicleId?: string;
  paintColor?: string;
  wheelColor?: string;
  wheelStyle?: string;
  spoiler?: string;
  accessories?: string;
  decal?: string;
  trackId?: string;
  roomName?: string;
  roomCode?: string;
  isPrivate?: boolean;
  totalLaps?: number;
}

interface TelemetryPacket {
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  steerAngle: number;
  speedKmh: number;
  currentLap: number;
  nextCheckpoint: number;
  totalProgress: number;
  finished: boolean;
  finishTimeMs: number;
  bestLapMs: number;
  distanceMeters: number;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export class RaceRoom extends Room<{ state: RaceRoomStateType }> {
  maxClients = 8;
  private lastPacketTime = new Map<string, number>();
  private lastVerifiedPos = new Map<string, { x: number; z: number; time: number }>();
  private racePersisted = false;
  private finishGraceTimer: ReturnType<typeof setTimeout> | null = null;

  onCreate(options: RaceRoomJoinOptions) {
    const track = getTrackById(options.trackId || 'city-circuit');
    const code = (options.roomCode || generateRoomCode()).toUpperCase().slice(0, 8);
    const isPrivate = Boolean(options.isPrivate);
    const totalLaps = Math.min(5, Math.max(1, Number(options.totalLaps || track.lapsDefault)));

    const state = new RaceRoomState({
      roomCode: code,
      roomName: (options.roomName || `${track.name} Room`).slice(0, 32),
      trackId: track.id,
      totalLaps,
      phase: 'lobby',
      isPrivate,
      maxPlayers: 8,
    });
    this.setState(state);

    this.setMetadata({
      roomCode: code,
      roomName: state.roomName,
      trackId: track.id,
      isPrivate,
      phase: 'lobby',
      totalLaps,
    });

    this.onMessage('ready', (client, payload: { ready?: boolean }) => {
      const racer = this.state.racers.get(client.sessionId);
      if (!racer || this.state.phase !== 'lobby') return;
      racer.ready = payload?.ready !== undefined ? Boolean(payload.ready) : !racer.ready;
      this.checkAutoStart();
    });

    this.onMessage('update_loadout', async (client, payload: Partial<RaceRoomJoinOptions>) => {
      const racer = this.state.racers.get(client.sessionId);
      if (!racer || this.state.phase !== 'lobby') return;

      const requestedVehicle = getVehicleById(payload.vehicleId || racer.vehicleId);
      // Verify ownership against database when authenticated
      if (racer.uid && !racer.uid.startsWith('guest-')) {
        const playerData = await getFullPlayerState(racer.uid);
        if (playerData && !playerData.ownedVehicles.includes(requestedVehicle.id)) {
          client.send('error_notice', { message: 'Vehicle not owned.' });
          return;
        }
      }

      racer.vehicleId = requestedVehicle.id;
      if (payload.paintColor) racer.paintColor = String(payload.paintColor).slice(0, 16);
      if (payload.wheelColor) racer.wheelColor = String(payload.wheelColor).slice(0, 16);
      if (payload.wheelStyle) racer.wheelStyle = String(payload.wheelStyle).slice(0, 24);
      if (payload.spoiler) racer.spoiler = String(payload.spoiler).slice(0, 24);
      if (payload.accessories) racer.accessories = String(payload.accessories).slice(0, 24);
      if (payload.decal) racer.decal = String(payload.decal).slice(0, 24);
    });

    this.onMessage('start_race', (client) => {
      if (this.state.phase !== 'lobby') return;
      if (client.sessionId !== this.state.hostSessionId) return;
      if (this.state.racers.size < 1) return;
      this.beginRace();
    });

    this.onMessage('telemetry', (client, data: TelemetryPacket) => {
      if (this.state.phase !== 'racing') return;
      const racer = this.state.racers.get(client.sessionId);
      if (!racer || !data) return;

      const now = Date.now();
      const prevTime = this.lastPacketTime.get(client.sessionId) ?? 0;
      // Rate limit (~55 Hz max)
      if (now - prevTime < 18) return;
      this.lastPacketTime.set(client.sessionId, now);

      // Anti-cheat movement & speed sanity checks
      const spec = getVehicleById(racer.vehicleId);
      const maxAllowedKmh = spec.topSpeedKmh * 1.25 + 25;
      const clampedSpeed = Math.min(maxAllowedKmh, Math.max(0, Number(data.speedKmh) || 0));

      const prevPos = this.lastVerifiedPos.get(client.sessionId);
      const nx = Number(data.x);
      const nz = Number(data.z);
      if (!Number.isFinite(nx) || !Number.isFinite(nz)) return;

      if (prevPos) {
        const dtSec = Math.max(0.02, (now - prevPos.time) / 1000);
        const maxDisp = (maxAllowedKmh / 3.6) * dtSec * 1.8 + 15;
        const dist = Math.hypot(nx - prevPos.x, nz - prevPos.z);
        // Reject impossible teleportation except checkpoint resets
        if (dist > maxDisp && dist > 120) {
          return;
        }
      }
      this.lastVerifiedPos.set(client.sessionId, { x: nx, z: nz, time: now });

      racer.x = nx;
      racer.y = Number(data.y) || 0.02;
      racer.z = nz;
      racer.yaw = Number(data.yaw) || 0;
      racer.vx = Number(data.vx) || 0;
      racer.vz = Number(data.vz) || 0;
      racer.steerAngle = Number(data.steerAngle) || 0;
      racer.speedKmh = Math.round(clampedSpeed);

      // Server-authoritative lap & checkpoint progression guard
      const incomingLap = Math.min(this.state.totalLaps, Math.max(1, Number(data.currentLap) || 1));
      if (incomingLap <= racer.currentLap + 1) {
        racer.currentLap = incomingLap;
      }
      racer.nextCheckpoint = Math.max(0, Math.min(9, Number(data.nextCheckpoint) || 0));
      racer.totalProgress = Math.max(racer.totalProgress, Number(data.totalProgress) || 0);
      racer.distanceMeters = Math.max(racer.distanceMeters, Math.round(Number(data.distanceMeters) || 0));

      if (Number(data.bestLapMs) > 4000) {
        racer.bestLapMs = Math.round(Number(data.bestLapMs));
      }

      if (data.finished && !racer.finished && racer.currentLap >= this.state.totalLaps) {
        const elapsedSinceStart = Math.max(5000, Date.now() - this.state.raceStartedAtMs);
        racer.finished = true;
        racer.finishTimeMs = Math.round(
          Math.max(elapsedSinceStart - 2000, Number(data.finishTimeMs) || elapsedSinceStart),
        );
        this.recalculatePositions();
        this.checkRaceCompletion();
      }
    });

    // Authoritative 25Hz position ranking tick
    this.setSimulationInterval(() => {
      if (this.state.phase === 'racing') {
        this.recalculatePositions();
      }
    }, 40);
  }

  async onAuth(_client: Client, options: RaceRoomJoinOptions) {
    if (options.token) {
      try {
        const decoded = await adminAuth.verifyIdToken(options.token);
        const profile = await getOrCreateProfile(
          decoded.uid,
          decoded.email || '',
          options.username || decoded.name,
          decoded.picture,
        );
        return {
          uid: decoded.uid,
          username: profile.username,
          authenticated: true,
        };
      } catch (err) {
        console.warn('Multiplayer token verification failed, rejecting auth:', err);
        throw new Error('Authentication token invalid.');
      }
    }
    return {
      uid: `guest-${Math.random().toString(36).slice(2, 10)}`,
      username: (options.username || 'GuestDriver').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 18) || 'GuestDriver',
      authenticated: false,
    };
  }

  async onJoin(
    client: Client,
    options: RaceRoomJoinOptions,
    authData?: { uid: string; username: string; authenticated: boolean },
  ) {
    const uid = authData?.uid || `guest-${client.sessionId.slice(0, 6)}`;
    const username = authData?.username || options.username || 'Driver';

    let chosenVehicle = getVehicleById(options.vehicleId || 'apex-gt').id;
    let customization = {
      paintColor: options.paintColor || '#EF4444',
      wheelColor: options.wheelColor || '#1E293B',
      wheelStyle: options.wheelStyle || 'sport-5',
      spoiler: options.spoiler || 'gt-wing',
      accessories: options.accessories || 'none',
      decal: options.decal || 'racing-stripe',
    };

    // Load authoritative vehicle ownership & saved customization from PostgreSQL
    if (authData?.authenticated) {
      const playerState = await getFullPlayerState(uid);
      if (playerState) {
        if (!playerState.ownedVehicles.includes(chosenVehicle)) {
          chosenVehicle = playerState.ownedVehicles[0] || 'apex-gt';
        }
        const saved = playerState.customizations.find((c) => c.vehicleId === chosenVehicle);
        if (saved) {
          customization = {
            paintColor: saved.paintColor,
            wheelColor: saved.wheelColor,
            wheelStyle: saved.wheelStyle,
            spoiler: saved.spoiler,
            accessories: saved.accessories,
            decal: saved.decal,
          };
        }
      }
    }

    const slot = this.state.racers.size;
    const racer = new RacerState({
      sessionId: client.sessionId,
      uid,
      username,
      vehicleId: chosenVehicle,
      paintColor: customization.paintColor,
      wheelColor: customization.wheelColor,
      wheelStyle: customization.wheelStyle,
      spoiler: customization.spoiler,
      accessories: customization.accessories,
      decal: customization.decal,
      ready: false,
      gridSlot: slot,
      position: slot + 1,
      connected: true,
    });

    this.state.racers.set(client.sessionId, racer);

    if (!this.state.hostSessionId) {
      this.state.hostSessionId = client.sessionId;
    }

    if (this.state.racers.size >= this.maxClients) {
      await this.lock();
    }
  }

  async onDrop(client: Client) {
    const racer = this.state.racers.get(client.sessionId);
    if (racer) {
      racer.connected = false;
    }
    try {
      await this.allowReconnection(client, 15);
      if (racer) racer.connected = true;
    } catch {
      // Timed out, onLeave will clean up
    }
  }

  onLeave(client: Client) {
    this.state.racers.delete(client.sessionId);
    this.lastPacketTime.delete(client.sessionId);
    this.lastVerifiedPos.delete(client.sessionId);

    if (this.state.hostSessionId === client.sessionId) {
      const nextHost = this.state.racers.keys().next().value;
      this.state.hostSessionId = nextHost || '';
    }

    if (this.state.phase === 'lobby' && this.state.racers.size < this.maxClients) {
      void this.unlock();
    }

    if (this.state.phase === 'racing') {
      this.checkRaceCompletion();
    }
  }

  onDispose() {
    if (this.finishGraceTimer) clearTimeout(this.finishGraceTimer);
  }

  private checkAutoStart() {
    if (this.state.phase !== 'lobby' || this.state.racers.size < 2) return;
    let allReady = true;
    this.state.racers.forEach((r) => {
      if (!r.ready) allReady = false;
    });
    if (allReady) {
      this.beginRace();
    }
  }

  private beginRace() {
    this.state.phase = 'racing';
    this.state.raceStartedAtMs = Date.now() + 3000;
    let slot = 0;
    this.state.racers.forEach((r) => {
      r.gridSlot = slot++;
      r.finished = false;
      r.currentLap = 1;
      r.nextCheckpoint = 1;
      r.totalProgress = 0;
    });

    void this.setMetadata({
      roomCode: this.state.roomCode,
      roomName: this.state.roomName,
      trackId: this.state.trackId,
      isPrivate: this.state.isPrivate,
      phase: 'racing',
      totalLaps: this.state.totalLaps,
    });
    void this.lock();
    this.broadcast('race_started', {
      trackId: this.state.trackId,
      totalLaps: this.state.totalLaps,
    });
  }

  private recalculatePositions() {
    const list: RacerStateType[] = [];
    this.state.racers.forEach((r) => list.push(r));

    list.sort((a, b) => {
      if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });

    list.forEach((r, idx) => {
      r.position = idx + 1;
    });
  }

  private checkRaceCompletion() {
    if (this.racePersisted || this.state.phase !== 'racing') return;

    let anyFinished = false;
    let allFinished = true;
    this.state.racers.forEach((r) => {
      if (r.finished) anyFinished = true;
      else allFinished = false;
    });

    if (allFinished && this.state.racers.size > 0) {
      void this.finalizeRace();
    } else if (anyFinished && !this.finishGraceTimer) {
      this.finishGraceTimer = setTimeout(() => {
        void this.finalizeRace();
      }, 20000);
    }
  }

  private async finalizeRace() {
    if (this.racePersisted) return;
    this.racePersisted = true;
    if (this.finishGraceTimer) {
      clearTimeout(this.finishGraceTimer);
      this.finishGraceTimer = null;
    }

    this.recalculatePositions();
    this.state.phase = 'finished';

    const participants: Array<{
      uid: string;
      vehicleId: string;
      finishingPosition: number;
      finishTimeMs: number;
      bestLapTimeMs: number;
      lapsCompleted: number;
      distanceMeters: number;
    }> = [];

    this.state.racers.forEach((r) => {
      if (!r.finished) {
        r.finishTimeMs = Math.max(10000, Date.now() - this.state.raceStartedAtMs);
      }
      if (!r.uid.startsWith('guest-')) {
        participants.push({
          uid: r.uid,
          vehicleId: r.vehicleId,
          finishingPosition: r.position,
          finishTimeMs: r.finishTimeMs,
          bestLapTimeMs: r.bestLapMs || Math.round(r.finishTimeMs / this.state.totalLaps),
          lapsCompleted: r.currentLap,
          distanceMeters: r.distanceMeters,
        });
      }
    });

    if (participants.length > 0) {
      try {
        const outcome = await recordVerifiedRaceResults({
          trackId: this.state.trackId,
          roomId: this.roomId,
          isMultiplayer: this.state.racers.size > 1,
          participants,
        });
        this.state.racers.forEach((r) => {
          const rw = outcome.rewards[r.uid];
          if (rw) {
            r.rewardCoins = rw.coins;
            r.rewardXp = rw.xp;
          }
        });
      } catch (err) {
        console.error('Failed to persist multiplayer race results:', err);
      }
    }

    this.broadcast('race_completed', {
      roomId: this.roomId,
    });
  }
}
