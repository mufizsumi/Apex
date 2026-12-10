import RAPIER from '@dimforge/rapier3d-compat';
import type { VehicleSpec } from '../shared/catalog.ts';
import type { CheckpointData, TrackBuildResult } from './trackGeometry.ts';

export interface DrivingInput {
  throttle: number; // 0..1
  brake: number;    // 0..1
  steer: number;    // -1 (right) .. +1 (left)
  handbrake: boolean;
}

export interface VehiclePhysicsState {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  speedMs: number;
  speedKmh: number;
  steerAngle: number;
  isDrifting: boolean;
  isBraking: boolean;
  pitch: number;
  roll: number;
  wheelSpin: number;
  collisionImpulse: number;
}

export interface LapProgressTracker {
  currentLap: number;      // 1-indexed
  nextCheckpoint: number;  // 0..checkpoints.length - 1
  passedCheckpoints: number;
  lapStartMs: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  finished: boolean;
  finishTimeMs: number | null;
  totalProgressScore: number;
  distanceMeters: number;
}

let rapierInitPromise: Promise<void> | null = null;
export function ensureRapierInit(): Promise<void> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init();
  }
  return rapierInitPromise;
}

interface VehicleBodyEntry {
  id: string;
  spec: VehicleSpec;
  body: RAPIER.RigidBody;
  state: VehiclePhysicsState;
  prevSpeedMs: number;
}

export class RacePhysicsWorld {
  private world: RAPIER.World;
  private vehicles = new Map<string, VehicleBodyEntry>();
  private checkpoints: CheckpointData[];
  private totalLength: number;

  constructor(track: TrackBuildResult) {
    this.world = new RAPIER.World({ x: 0, y: -15, z: 0 });
    this.checkpoints = track.checkpoints;
    this.totalLength = track.totalLength;

    // Ground collider
    const groundDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0);
    const groundBody = this.world.createRigidBody(groundDesc);
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(1000, 0.5, 1000).setFriction(0.1), groundBody);

    // Track boundary barrier colliders
    const wallBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    for (let i = 0; i < track.wallSegments.length; i += 2) {
      const segA = track.wallSegments[i];
      const segB = track.wallSegments[i + 1];
      for (const seg of [segA, segB]) {
        if (!seg) continue;
        const mx = (seg.ax + seg.bx) * 0.5;
        const mz = (seg.az + seg.bz) * 0.5;
        const dx = seg.bx - seg.ax;
        const dz = seg.bz - seg.az;
        const len = Math.hypot(dx, dz);
        if (len < 0.2) continue;
        const angle = Math.atan2(dx, dz);
        const halfLen = len * 0.52;
        const qy = Math.sin(angle * 0.5);
        const qw = Math.cos(angle * 0.5);
        const col = RAPIER.ColliderDesc.cuboid(0.45, 1.4, halfLen)
          .setTranslation(mx, 0.7, mz)
          .setRotation({ x: 0, y: qy, z: 0, w: qw })
          .setRestitution(0.35)
          .setFriction(0.15);
        this.world.createCollider(col, wallBody);
      }
    }
  }

  addVehicle(
    id: string,
    spec: VehicleSpec,
    spawn: { x: number; y: number; z: number; yaw: number },
  ) {
    const qy = Math.sin(spawn.yaw * 0.5);
    const qw = Math.cos(spawn.yaw * 0.5);

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spawn.x, spawn.y, spawn.z)
      .setRotation({ x: 0, y: qy, z: 0, w: qw })
      .setLinearDamping(0.25)
      .setAngularDamping(2.8)
      .enabledRotations(false, true, false)
      .setCcdEnabled(true);

    const body = this.world.createRigidBody(bodyDesc);
    const colliderDesc = RAPIER.ColliderDesc.cuboid(0.95, 0.55, 2.1)
      .setDensity(spec.massKg / 4.2)
      .setRestitution(0.25)
      .setFriction(0.12);
    this.world.createCollider(colliderDesc, body);

    const state: VehiclePhysicsState = {
      id,
      x: spawn.x,
      y: spawn.y,
      z: spawn.z,
      yaw: spawn.yaw,
      vx: 0,
      vz: 0,
      speedMs: 0,
      speedKmh: 0,
      steerAngle: 0,
      isDrifting: false,
      isBraking: false,
      pitch: 0,
      roll: 0,
      wheelSpin: 0,
      collisionImpulse: 0,
    };

    this.vehicles.set(id, { id, spec, body, state, prevSpeedMs: 0 });
  }

  resetVehicle(id: string, pos: { x: number; y: number; z: number; yaw: number }) {
    const entry = this.vehicles.get(id);
    if (!entry) return;
    const qy = Math.sin(pos.yaw * 0.5);
    const qw = Math.cos(pos.yaw * 0.5);
    entry.body.setTranslation({ x: pos.x, y: pos.y + 0.3, z: pos.z }, true);
    entry.body.setRotation({ x: 0, y: qy, z: 0, w: qw }, true);
    entry.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    entry.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    entry.state.x = pos.x;
    entry.state.y = pos.y + 0.3;
    entry.state.z = pos.z;
    entry.state.yaw = pos.yaw;
    entry.state.speedMs = 0;
    entry.state.speedKmh = 0;
  }

  stepVehicle(id: string, input: DrivingInput, dt: number, sensitivity = 1.0) {
    const entry = this.vehicles.get(id);
    if (!entry) return;

    const { body, spec, state } = entry;
    const rot = body.rotation();
    const yaw = Math.atan2(2 * (rot.w * rot.y + rot.x * rot.z), 1 - 2 * (rot.y * rot.y + rot.z * rot.z));
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    const vel = body.linvel();
    const forwardSpeed = vel.x * fwdX + vel.z * fwdZ;
    const lateralSpeed = vel.x * rightX + vel.z * rightZ;

    const maxSpeedMs = (spec.topSpeedKmh / 3.6);
    const accelForce = 18 + (spec.acceleration / 100) * 26;
    const brakeForce = 24 + (spec.braking / 100) * 26;

    let longAccel = 0;
    let isBraking = false;

    if (input.throttle > 0.01) {
      const speedRatio = Math.max(0, forwardSpeed / maxSpeedMs);
      const torqueCurve = Math.max(0.08, 1 - Math.pow(speedRatio, 1.55));
      longAccel += input.throttle * accelForce * torqueCurve;
    }

    if (input.brake > 0.01) {
      isBraking = true;
      if (forwardSpeed > 1.2) {
        longAccel -= input.brake * brakeForce;
      } else {
        // Reverse gear (capped)
        if (forwardSpeed > -16) {
          longAccel -= input.brake * 15;
        }
      }
    }

    if (input.handbrake && Math.abs(forwardSpeed) > 1.5) {
      isBraking = true;
      longAccel -= Math.sign(forwardSpeed) * 9.5;
    }

    // Rolling resistance + aerodynamic drag
    const drag = forwardSpeed * 0.065 + forwardSpeed * Math.abs(forwardSpeed) * 0.0042;
    longAccel -= drag;

    // Lateral tire grip & drift physics
    const baseGrip = 4.2 + (spec.grip / 100) * 5.2;
    const effectiveGrip = input.handbrake ? baseGrip * 0.28 : baseGrip;
    const lateralDamping = Math.min(1, effectiveGrip * dt);
    const newForwardSpeed = forwardSpeed + longAccel * dt;
    const newLateralSpeed = lateralSpeed * (1 - lateralDamping);

    const targetVx = fwdX * newForwardSpeed + rightX * newLateralSpeed;
    const targetVz = fwdZ * newForwardSpeed + rightZ * newLateralSpeed;
    body.setLinvel({ x: targetVx, y: vel.y, z: targetVz }, true);

    // Steering angular velocity
    const speedFactor = Math.min(1, Math.abs(forwardSpeed) / 7.5);
    const highSpeedStability = 1 - Math.min(0.45, Math.abs(forwardSpeed) / (maxSpeedMs * 1.4));
    const steerSign = forwardSpeed >= -0.4 ? 1 : -1;
    const maxTurnRate = (1.65 + (spec.handling / 100) * 1.35) * sensitivity;
    const driftBonus = input.handbrake ? 1.35 : 1.0;
    const targetYawRate =
      input.steer * steerSign * speedFactor * highSpeedStability * maxTurnRate * driftBonus;

    body.setAngvel({ x: 0, y: targetYawRate, z: 0 }, true);

    // Smooth visual state updates
    state.steerAngle += (input.steer * 0.42 - state.steerAngle) * Math.min(1, dt * 12);
    state.isDrifting = Math.abs(lateralSpeed) > 4.2 && Math.abs(forwardSpeed) > 10;
    state.isBraking = isBraking;

    const targetPitch = (longAccel / 32) * -0.045;
    const targetRoll = (lateralSpeed * targetYawRate * 0.008) + input.steer * (Math.abs(forwardSpeed) / maxSpeedMs) * 0.055;
    state.pitch += (targetPitch - state.pitch) * Math.min(1, dt * 10);
    state.roll += (targetRoll - state.roll) * Math.min(1, dt * 10);
    state.wheelSpin += (newForwardSpeed / 0.38) * dt;
  }

  stepWorld(dt: number) {
    this.world.timestep = Math.min(dt, 1 / 30);
    this.world.step();

    for (const entry of this.vehicles.values()) {
      const pos = entry.body.translation();
      const rot = entry.body.rotation();
      const vel = entry.body.linvel();
      const yaw = Math.atan2(2 * (rot.w * rot.y + rot.x * rot.z), 1 - 2 * (rot.y * rot.y + rot.z * rot.z));
      const speedMs = Math.hypot(vel.x, vel.z);

      // Detect sudden deceleration from collision
      const deltaSpeed = entry.prevSpeedMs - speedMs;
      entry.state.collisionImpulse = deltaSpeed > 4.5 ? Math.min(1, deltaSpeed / 20) : 0;
      entry.prevSpeedMs = speedMs;

      entry.state.x = pos.x;
      entry.state.y = Math.max(0.02, pos.y - 0.55);
      entry.state.z = pos.z;
      entry.state.yaw = yaw;
      entry.state.vx = vel.x;
      entry.state.vz = vel.z;
      entry.state.speedMs = speedMs;
      entry.state.speedKmh = Math.round(speedMs * 3.6);
    }
  }

  getState(id: string): VehiclePhysicsState | undefined {
    return this.vehicles.get(id)?.state;
  }

  getCheckpoints() {
    return this.checkpoints;
  }

  getTotalLength() {
    return this.totalLength;
  }

  dispose() {
    this.world.free();
    this.vehicles.clear();
  }
}

export function createLapTracker(startTimeMs: number): LapProgressTracker {
  return {
    currentLap: 1,
    nextCheckpoint: 1, // CP 0 is start/finish line; first gate is CP 1
    passedCheckpoints: 0,
    lapStartMs: startTimeMs,
    bestLapMs: null,
    lastLapMs: null,
    finished: false,
    finishTimeMs: null,
    totalProgressScore: 0,
    distanceMeters: 0,
  };
}

export function updateLapTracker(
  tracker: LapProgressTracker,
  x: number,
  z: number,
  checkpoints: CheckpointData[],
  totalLaps: number,
  raceElapsedMs: number,
  totalTrackLength: number,
): { lapCompleted: boolean; raceFinished: boolean } {
  if (tracker.finished) return { lapCompleted: false, raceFinished: false };

  const cpCount = checkpoints.length;
  const targetCp = checkpoints[tracker.nextCheckpoint];
  const dx = x - targetCp.position.x;
  const dz = z - targetCp.position.z;
  const distSq = dx * dx + dz * dz;
  const gateRadius = targetCp.width * 0.95;

  let lapCompleted = false;
  let raceFinished = false;

  if (distSq <= gateRadius * gateRadius) {
    tracker.passedCheckpoints++;
    if (tracker.nextCheckpoint === 0 && tracker.passedCheckpoints >= cpCount) {
      // Completed a valid lap after passing all checkpoints in order!
      const lapTime = raceElapsedMs - tracker.lapStartMs;
      tracker.lastLapMs = lapTime;
      if (tracker.bestLapMs === null || lapTime < tracker.bestLapMs) {
        tracker.bestLapMs = lapTime;
      }
      tracker.lapStartMs = raceElapsedMs;
      lapCompleted = true;

      if (tracker.currentLap >= totalLaps) {
        tracker.finished = true;
        tracker.finishTimeMs = raceElapsedMs;
        raceFinished = true;
      } else {
        tracker.currentLap++;
      }
    }
    tracker.nextCheckpoint = (tracker.nextCheckpoint + 1) % cpCount;
  }

  // Continuous progress score for accurate live race standings
  const nextDist = Math.hypot(
    x - checkpoints[tracker.nextCheckpoint].position.x,
    z - checkpoints[tracker.nextCheckpoint].position.z,
  );
  const completedInLap =
    tracker.nextCheckpoint === 0 ? cpCount - 1 : tracker.nextCheckpoint - 1;
  tracker.totalProgressScore =
    (tracker.currentLap - 1) * totalTrackLength +
    (completedInLap / cpCount) * totalTrackLength +
    Math.max(0, 60 - nextDist);

  return { lapCompleted, raceFinished };
}
