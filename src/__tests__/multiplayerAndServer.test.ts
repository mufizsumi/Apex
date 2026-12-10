// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Client } from '@colyseus/sdk';
import { RaceRoom } from '../rooms/RaceRoom.ts';
import type { RaceRoomStateType } from '../rooms/RaceState.ts';

describe('Colyseus Online Multiplayer RaceRoom Integration', () => {
  let server: Server;
  let port = 0;

  beforeAll(async () => {
    const transport = new WebSocketTransport({
      pingInterval: 3000,
      pingMaxRetries: 3,
    });
    server = new Server({
      transport,
      greet: false,
    });
    server.define('race_room', RaceRoom);

    await new Promise<void>((resolve) => {
      const httpServer = (transport as unknown as { server: { listen: (p: number, cb: () => void) => void; address: () => { port: number } } }).server;
      void httpServer;
      // Pick ephemeral port on localhost
      const testPort = 39400 + Math.floor(Math.random() * 500);
      port = testPort;
      server.listen(testPort, '127.0.0.1').then(() => resolve());
    });
  });

  afterAll(async () => {
    await server.gracefullyShutdown(false);
  });

  it('supports room creation, multi-client join, ready-up auto-start, telemetry sync, and leave', async () => {
    const sdk1 = new Client(`ws://127.0.0.1:${port}`);
    const sdk2 = new Client(`ws://127.0.0.1:${port}`);

    const room1 = await sdk1.create<RaceRoomStateType>('race_room', {
      username: 'PilotAlpha',
      vehicleId: 'apex-gt',
      trackId: 'desert-highway',
      totalLaps: 2,
      roomName: 'Integration Test GP',
      isPrivate: false,
    });

    const room2 = await sdk2.joinById<RaceRoomStateType>(room1.roomId, {
      username: 'PilotBeta',
      vehicleId: 'vortex-ev',
    });

    // Allow state patch sync
    await new Promise((r) => setTimeout(r, 150));

    expect(room1.state.trackId).toBe('desert-highway');
    expect(room1.state.totalLaps).toBe(2);
    expect(room1.state.racers.size).toBe(2);
    expect(room1.state.roomCode.length).toBeGreaterThanOrEqual(4);
    expect(room1.state.phase).toBe('lobby');

    // Both drivers ready up -> triggers auto-start to 'racing'
    room1.send('ready', { ready: true });
    room2.send('ready', { ready: true });

    await new Promise((r) => setTimeout(r, 150));
    expect(room1.state.phase).toBe('racing');
    expect(room2.state.phase).toBe('racing');

    // Send live telemetry from both players
    room1.send('telemetry', {
      x: 10,
      y: 0.02,
      z: -45,
      yaw: 0.2,
      vx: 0,
      vz: -35,
      steerAngle: 0.05,
      speedKmh: 126,
      currentLap: 1,
      nextCheckpoint: 2,
      totalProgress: 420,
      finished: false,
      finishTimeMs: 0,
      bestLapMs: 0,
      distanceMeters: 420,
    });

    room2.send('telemetry', {
      x: 4,
      y: 0.02,
      z: -20,
      yaw: 0.1,
      vx: 0,
      vz: -28,
      steerAngle: 0,
      speedKmh: 100,
      currentLap: 1,
      nextCheckpoint: 1,
      totalProgress: 180,
      finished: false,
      finishTimeMs: 0,
      bestLapMs: 0,
      distanceMeters: 180,
    });

    await new Promise((r) => setTimeout(r, 150));

    const r1 = room1.state.racers.get(room1.sessionId);
    const r2 = room1.state.racers.get(room2.sessionId);
    expect(r1?.speedKmh).toBe(126);
    expect(r2?.speedKmh).toBe(100);
    expect(r1?.position).toBe(1);
    expect(r2?.position).toBe(2);

    await room2.leave(true);
    await room1.leave(true);
  });
});
