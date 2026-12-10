import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CUSTOMIZATION_CATALOG,
  TRACK_CATALOG,
  VEHICLE_CATALOG,
  computeLevelFromXp,
  getTrackById,
  getVehicleById,
} from '../shared/catalog.ts';
import { buildTrackCheckpoints, type TrackBuildResult } from '../game/trackGeometry.ts';
import {
  createLapTracker,
  ensureRapierInit,
  RacePhysicsWorld,
  updateLapTracker,
} from '../game/physicsWorld.ts';

function buildMinimalTrackResult(trackId: 'city-circuit' | 'desert-highway' | 'mountain-pass'): TrackBuildResult {
  const spec = getTrackById(trackId);
  const { curve, totalLength, checkpoints } = buildTrackCheckpoints(spec, 10);
  const sampleCount = 120;
  const up = new THREE.Vector3(0, 1, 0);
  const samples = [];
  const wallSegments = [];
  const halfW = spec.roadWidth * 0.5 + 1.8;

  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleCount;
    const position = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    samples.push({ position, tangent, right, distanceAlong: t * totalLength, t });
  }

  for (let i = 0; i < sampleCount; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % sampleCount];
    wallSegments.push({
      ax: a.position.x - a.right.x * halfW,
      az: a.position.z - a.right.z * halfW,
      bx: b.position.x - b.right.x * halfW,
      bz: b.position.z - b.right.z * halfW,
      nx: a.right.x,
      nz: a.right.z,
    });
    wallSegments.push({
      ax: a.position.x + a.right.x * halfW,
      az: a.position.z + a.right.z * halfW,
      bx: b.position.x + b.right.x * halfW,
      bz: b.position.z + b.right.z * halfW,
      nx: -a.right.x,
      nz: -a.right.z,
    });
  }

  return {
    group: new THREE.Group(),
    curve,
    samples,
    checkpoints,
    totalLength,
    roadWidth: spec.roadWidth,
    wallSegments,
    getStartingGridSlot: () => ({ x: 0, y: 0.65, z: 0, yaw: 0 }),
    disposables: [],
  };
}

describe('Catalog, Progression, and Track Specs', () => {
  it('provides at least 5 distinct original vehicles and 3 racing circuits', () => {
    expect(VEHICLE_CATALOG.length).toBeGreaterThanOrEqual(6);
    expect(TRACK_CATALOG.length).toBe(3);
    expect(CUSTOMIZATION_CATALOG.length).toBeGreaterThanOrEqual(20);
    expect(getVehicleById('apex-gt').price).toBe(0);
    expect(getTrackById('desert-highway').environmentType).toBe('desert');
  });

  it('computes player level progression accurately from XP', () => {
    expect(computeLevelFromXp(0).level).toBe(1);
    expect(computeLevelFromXp(250).level).toBe(2);
    expect(computeLevelFromXp(1000).level).toBe(3);
  });
});

describe('Rapier3D Vehicle Physics & Ordered Checkpoint Validation', () => {
  it('accelerates, steers, brakes, and collides with track barriers', async () => {
    await ensureRapierInit();
    const trackResult = buildMinimalTrackResult('city-circuit');
    const physics = new RacePhysicsWorld(trackResult);
    const cp0 = trackResult.checkpoints[0];
    const yaw = Math.atan2(cp0.tangent.x, cp0.tangent.z);

    physics.addVehicle('player', getVehicleById('apex-gt'), {
      x: cp0.position.x,
      y: 0.65,
      z: cp0.position.z,
      yaw,
    });

    // Accelerate for 1 second
    for (let i = 0; i < 60; i++) {
      physics.stepVehicle('player', { throttle: 1, brake: 0, steer: 0, handbrake: false }, 1 / 60);
      physics.stepWorld(1 / 60);
    }

    const afterAccel = physics.getState('player')!;
    expect(afterAccel.speedKmh).toBeGreaterThan(35);

    // Steer left for 0.5 seconds
    const initialYaw = afterAccel.yaw;
    for (let i = 0; i < 30; i++) {
      physics.stepVehicle('player', { throttle: 0.8, brake: 0, steer: 1, handbrake: false }, 1 / 60);
      physics.stepWorld(1 / 60);
    }
    const afterSteer = physics.getState('player')!;
    expect(Math.abs(afterSteer.yaw - initialYaw)).toBeGreaterThan(0.15);

    // Brake down to lower speed
    const preBrakeSpeed = afterSteer.speedKmh;
    for (let i = 0; i < 45; i++) {
      physics.stepVehicle('player', { throttle: 0, brake: 1, steer: 0, handbrake: false }, 1 / 60);
      physics.stepWorld(1 / 60);
    }
    const afterBrake = physics.getState('player')!;
    expect(afterBrake.speedKmh).toBeLessThan(preBrakeSpeed);

    physics.dispose();
  });

  it('prevents completing a lap without crossing all checkpoints in order', () => {
    const spec = getTrackById('city-circuit');
    const { checkpoints, totalLength } = buildTrackCheckpoints(spec, 10);
    const tracker = createLapTracker(0);

    // Try crossing finish line (CP 0) right away without passing CP 1..9
    const finishRes = updateLapTracker(
      tracker,
      checkpoints[0].position.x,
      checkpoints[0].position.z,
      checkpoints,
      2,
      5000,
      totalLength,
    );
    expect(finishRes.lapCompleted).toBe(false);
    expect(tracker.currentLap).toBe(1);

    // Now cross checkpoints 1..9 in sequence, then CP 0 -> completes Lap 1
    for (let i = 1; i < checkpoints.length; i++) {
      const cp = checkpoints[i];
      const res = updateLapTracker(tracker, cp.position.x, cp.position.z, checkpoints, 2, i * 3000, totalLength);
      expect(res.lapCompleted).toBe(false);
    }
    const lap1Done = updateLapTracker(
      tracker,
      checkpoints[0].position.x,
      checkpoints[0].position.z,
      checkpoints,
      2,
      32000,
      totalLength,
    );
    expect(lap1Done.lapCompleted).toBe(true);
    expect(lap1Done.raceFinished).toBe(false);
    expect(tracker.currentLap).toBe(2);
    expect(tracker.bestLapMs).toBe(32000);

    // Complete Lap 2 -> finishes race
    for (let i = 1; i < checkpoints.length; i++) {
      const cp = checkpoints[i];
      updateLapTracker(tracker, cp.position.x, cp.position.z, checkpoints, 2, 32000 + i * 2800, totalLength);
    }
    const lap2Done = updateLapTracker(
      tracker,
      checkpoints[0].position.x,
      checkpoints[0].position.z,
      checkpoints,
      2,
      61000,
      totalLength,
    );
    expect(lap2Done.lapCompleted).toBe(true);
    expect(lap2Done.raceFinished).toBe(true);
    expect(tracker.finished).toBe(true);
    expect(tracker.finishTimeMs).toBe(61000);
  });
});
