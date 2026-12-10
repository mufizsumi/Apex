import { schema, t, type SchemaType } from '@colyseus/schema';

export const RacerState = schema(
  {
    sessionId: t.string(),
    uid: t.string(),
    username: t.string(),
    vehicleId: t.string(),
    paintColor: t.string(),
    wheelColor: t.string(),
    wheelStyle: t.string(),
    spoiler: t.string(),
    accessories: t.string(),
    decal: t.string(),
    ready: t.boolean().default(false),
    gridSlot: t.uint8().default(0),
    x: t.float32().default(0),
    y: t.float32().default(0),
    z: t.float32().default(0),
    yaw: t.float32().default(0),
    vx: t.float32().default(0),
    vz: t.float32().default(0),
    steerAngle: t.float32().default(0),
    speedKmh: t.uint16().default(0),
    currentLap: t.uint8().default(1),
    nextCheckpoint: t.uint8().default(1),
    totalProgress: t.float32().default(0),
    position: t.uint8().default(1),
    finished: t.boolean().default(false),
    finishTimeMs: t.uint32().default(0),
    bestLapMs: t.uint32().default(0),
    distanceMeters: t.uint32().default(0),
    rewardCoins: t.uint32().default(0),
    rewardXp: t.uint32().default(0),
    connected: t.boolean().default(true),
  },
  'RacerState',
);

export type RacerStateType = SchemaType<typeof RacerState>;

export const RaceRoomState = schema(
  {
    roomCode: t.string(),
    roomName: t.string(),
    trackId: t.string().default('city-circuit'),
    totalLaps: t.uint8().default(3),
    phase: t.string().default('lobby'), // 'lobby' | 'racing' | 'finished'
    isPrivate: t.boolean().default(false),
    hostSessionId: t.string().default(''),
    maxPlayers: t.uint8().default(8),
    raceStartedAtMs: t.float64().default(0),
    racers: t.map(RacerState),
  },
  'RaceRoomState',
);

export type RaceRoomStateType = SchemaType<typeof RaceRoomState>;
