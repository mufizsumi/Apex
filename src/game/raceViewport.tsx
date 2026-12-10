import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getTrackById, getVehicleById } from '../shared/catalog.ts';
import { audioEngine } from './audioEngine.ts';
import {
  createLapTracker,
  ensureRapierInit,
  RacePhysicsWorld,
  updateLapTracker,
  type DrivingInput,
  type LapProgressTracker,
} from './physicsWorld.ts';
import { buildTrackScene } from './trackGeometry.ts';
import {
  buildVehicleMesh,
  type VehicleCustomizationConfig,
  type VehicleMeshBundle,
} from './vehicleBuilder.ts';

export type CameraMode = 'chase' | 'hood' | 'cockpit';

export interface RacerTelemetrySnapshot {
  sessionId: string;
  username: string;
  vehicleId: string;
  x: number;
  z: number;
  yaw: number;
  currentLap: number;
  position: number;
  finished: boolean;
  finishTimeMs: number | null;
  bestLapMs: number | null;
  isLocal: boolean;
}

export interface RaceHudUpdate {
  countdownText: string; // '3' | '2' | '1' | 'GO!' | ''
  speedKmh: number;
  currentLap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  raceTimeMs: number;
  currentLapTimeMs: number;
  bestLapMs: number | null;
  isDrifting: boolean;
  racers: RacerTelemetrySnapshot[];
}

export interface RemoteRacerState {
  sessionId: string;
  username: string;
  vehicleId: string;
  paintColor: string;
  wheelColor: string;
  wheelStyle: string;
  spoiler: string;
  accessories: string;
  decal: string;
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
  finished: boolean;
  finishTimeMs: number;
  bestLapMs: number;
  position: number;
}

export interface RaceViewportHandle {
  resetVehicle: () => void;
  cycleCamera: () => void;
}

interface RaceViewportProps {
  trackId: 'city-circuit' | 'desert-highway' | 'mountain-pass';
  vehicleId: string;
  customization: VehicleCustomizationConfig;
  totalLaps: number;
  playerName: string;
  isMultiplayer: boolean;
  localGridSlot: number;
  cameraMode: CameraMode;
  onCameraModeChange: (mode: CameraMode) => void;
  controlSensitivity: number;
  graphicsQuality: 'low' | 'medium' | 'high';
  mobileInputRef: React.MutableRefObject<DrivingInput>;
  remoteRacersRef: React.MutableRefObject<Map<string, RemoteRacerState>>;
  onSendNetworkInput?: (payload: {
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
  }) => void;
  onHudUpdate: (hud: RaceHudUpdate) => void;
  onRaceFinished: (summary: {
    position: number;
    finishTimeMs: number;
    bestLapMs: number;
    lapsCompleted: number;
    distanceMeters: number;
    standings: RacerTelemetrySnapshot[];
  }) => void;
  onReady?: () => void;
  actionRef?: React.MutableRefObject<RaceViewportHandle | null>;
}

const _camPos = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export function RaceViewport({
  trackId,
  vehicleId,
  customization,
  totalLaps,
  playerName,
  isMultiplayer,
  localGridSlot,
  cameraMode,
  onCameraModeChange,
  controlSensitivity,
  graphicsQuality,
  mobileInputRef,
  remoteRacersRef,
  onSendNetworkInput,
  onHudUpdate,
  onRaceFinished,
  onReady,
  actionRef,
}: RaceViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  const sensitivityRef = useRef(controlSensitivity);
  const onHudRef = useRef(onHudUpdate);
  const onFinishedRef = useRef(onRaceFinished);
  const onSendNetRef = useRef(onSendNetworkInput);
  const onReadyRef = useRef(onReady);
  const onCamChangeRef = useRef(onCameraModeChange);

  cameraModeRef.current = cameraMode;
  sensitivityRef.current = controlSensitivity;
  onHudRef.current = onHudUpdate;
  onFinishedRef.current = onRaceFinished;
  onSendNetRef.current = onSendNetworkInput;
  onReadyRef.current = onReady;
  onCamChangeRef.current = onCameraModeChange;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let frameId = 0;
    let physicsWorld: RacePhysicsWorld | null = null;
    let renderer: THREE.WebGLRenderer | null = null;

    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      keys[e.code] = true;
      if (e.code === 'KeyC' && !e.repeat) {
        const order: CameraMode[] = ['chase', 'hood', 'cockpit'];
        const next = order[(order.indexOf(cameraModeRef.current) + 1) % order.length];
        cameraModeRef.current = next;
        onCamChangeRef.current(next);
      }
      if (e.code === 'KeyR' && !e.repeat) {
        handleResetVehicle();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };

    let handleResetVehicle = () => {};

    async function bootstrap() {
      await ensureRapierInit();
      if (disposed || !container) return;

      const isSoftwareGl = detectSoftwareGl();
      const trackSpec = getTrackById(trackId);
      const vehicleSpec = getVehicleById(vehicleId);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(trackSpec.skyColor);
      scene.fog = new THREE.FogExp2(trackSpec.fogColor, 0.0042);

      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      const camera = new THREE.PerspectiveCamera(64, w / h, 0.15, 750);

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && graphicsQuality !== 'low',
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      const dprCap = graphicsQuality === 'low' ? 1 : graphicsQuality === 'medium' ? 1.5 : 2;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, dprCap));
      renderer.setSize(w, h);
      renderer.shadowMap.enabled = !isSoftwareGl && graphicsQuality !== 'low';
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
      roomEnv.dispose();
      pmrem.dispose();

      // Outdoor Lighting Rig
      const hemi = new THREE.HemisphereLight(
        trackSpec.environmentType === 'city' ? '#60A5FA' : '#FDE68A',
        '#1E293B',
        trackSpec.environmentType === 'city' ? 0.65 : 0.85,
      );
      scene.add(hemi);

      const sun = new THREE.DirectionalLight(
        trackSpec.environmentType === 'city' ? '#E2E8F0' : '#FFF4E0',
        trackSpec.environmentType === 'city' ? 1.35 : 1.9,
      );
      sun.position.set(110, 140, 80);
      sun.castShadow = !isSoftwareGl && graphicsQuality !== 'low';
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.03;
      const d = 180;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.camera.far = 420;
      scene.add(sun);

      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const trackBuilt = buildTrackScene(trackSpec, maxAniso);
      scene.add(trackBuilt.group);

      physicsWorld = new RacePhysicsWorld(trackBuilt);

      // Local Player Vehicle
      const localSpawn = trackBuilt.getStartingGridSlot(localGridSlot);
      physicsWorld.addVehicle('local', vehicleSpec, localSpawn);
      const localMesh = buildVehicleMesh(vehicleSpec, customization, isSoftwareGl);
      localMesh.root.position.set(localSpawn.x, 0.02, localSpawn.z);
      localMesh.root.rotation.y = localSpawn.yaw;
      scene.add(localMesh.root);

      // Initialize camera behind car
      _camPos.set(
        localSpawn.x - Math.sin(localSpawn.yaw) * 7.5,
        localSpawn.y + 3.0,
        localSpawn.z - Math.cos(localSpawn.yaw) * 7.5,
      );
      camera.position.copy(_camPos);
      camera.lookAt(localSpawn.x, localSpawn.y + 0.9, localSpawn.z);

      // Single-Player AI Practice Opponents (only in offline solo mode, never in online multiplayer)
      interface AiOpponent {
        id: string;
        name: string;
        vehicleId: string;
        bundle: VehicleMeshBundle;
        tracker: LapProgressTracker;
        targetSpeedFactor: number;
        laneOffset: number;
        waypointCursor: number;
      }
      const aiOpponents: AiOpponent[] = [];
      if (!isMultiplayer) {
        const aiConfigs = [
          { id: 'ai-1', name: 'K. Sato', vehicleId: 'nomad-rally', color: '#F59E0B', speed: 0.84, lane: -3.0 },
          { id: 'ai-2', name: 'M. Lindqvist', vehicleId: 'vortex-ev', color: '#06B6D4', speed: 0.89, lane: 3.0 },
          { id: 'ai-3', name: 'E. Moreau', vehicleId: 'phantom-rs', color: '#E2E8F0', speed: 0.92, lane: -1.2 },
        ];
        aiConfigs.forEach((ai, idx) => {
          const spawn = trackBuilt.getStartingGridSlot(idx + 1);
          const aiSpec = getVehicleById(ai.vehicleId);
          physicsWorld!.addVehicle(ai.id, aiSpec, spawn);
          const bundle = buildVehicleMesh(
            aiSpec,
            {
              paintColor: ai.color,
              wheelColor: '#1E293B',
              wheelStyle: 'turbo-mesh',
              spoiler: 'gt-wing',
              accessories: 'none',
              decal: 'racing-stripe',
            },
            isSoftwareGl,
          );
          bundle.root.position.set(spawn.x, 0.02, spawn.z);
          bundle.root.rotation.y = spawn.yaw;
          scene.add(bundle.root);
          aiOpponents.push({
            id: ai.id,
            name: ai.name,
            vehicleId: ai.vehicleId,
            bundle,
            tracker: createLapTracker(0),
            targetSpeedFactor: ai.speed,
            laneOffset: ai.lane,
            waypointCursor: 0,
          });
        });
      }

      // Remote Multiplayer Vehicle Pool
      const remoteBundles = new Map<
        string,
        {
          bundle: VehicleMeshBundle;
          smoothX: number;
          smoothZ: number;
          smoothYaw: number;
          wheelSpin: number;
        }
      >();

      const localTracker = createLapTracker(0);

      handleResetVehicle = () => {
        if (!physicsWorld) return;
        const cpIdx = (localTracker.nextCheckpoint - 1 + trackBuilt.checkpoints.length) % trackBuilt.checkpoints.length;
        const cp = trackBuilt.checkpoints[cpIdx];
        const yaw = Math.atan2(cp.tangent.x, cp.tangent.z);
        physicsWorld.resetVehicle('local', {
          x: cp.position.x,
          y: 0.65,
          z: cp.position.z,
          yaw,
        });
      };

      if (actionRef) {
        actionRef.current = {
          resetVehicle: handleResetVehicle,
          cycleCamera: () => {
            const order: CameraMode[] = ['chase', 'hood', 'cockpit'];
            const next = order[(order.indexOf(cameraModeRef.current) + 1) % order.length];
            cameraModeRef.current = next;
            onCamChangeRef.current(next);
          },
        };
      }

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      const onResize = () => {
        if (!container || !renderer || disposed) return;
        const nw = container.clientWidth || window.innerWidth;
        const nh = container.clientHeight || window.innerHeight;
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      };
      window.addEventListener('resize', onResize);

      audioEngine.startEngine();
      onReadyRef.current?.();

      const startWallMs = performance.now();
      const countdownDurationMs = 3400;
      let lastCountdownStep = 4;
      let raceStarted = false;
      let finishDispatched = false;
      let lastFrameMs = performance.now();
      let lastHudEmitMs = 0;
      let lastNetEmitMs = 0;
      let prevX = localSpawn.x;
      let prevZ = localSpawn.z;

      function afterDraw(cb: () => void) {
        if (!renderer) return;
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
        if (!sync) {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        gl.flush();
        const poll = () => {
          if (disposed) {
            gl.deleteSync(sync);
            return;
          }
          const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      const tick = () => {
        if (disposed || !physicsWorld || !renderer) return;

        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.004, (now - lastFrameMs) / 1000));
        lastFrameMs = now;

        const elapsedSinceMount = now - startWallMs;
        let countdownText = '';
        if (elapsedSinceMount < 1000) {
          countdownText = '3';
          if (lastCountdownStep > 3) {
            lastCountdownStep = 3;
            audioEngine.playCountdownBeep(false);
          }
        } else if (elapsedSinceMount < 2000) {
          countdownText = '2';
          if (lastCountdownStep > 2) {
            lastCountdownStep = 2;
            audioEngine.playCountdownBeep(false);
          }
        } else if (elapsedSinceMount < 3000) {
          countdownText = '1';
          if (lastCountdownStep > 1) {
            lastCountdownStep = 1;
            audioEngine.playCountdownBeep(false);
          }
        } else if (elapsedSinceMount < countdownDurationMs) {
          countdownText = 'GO!';
          if (!raceStarted) {
            raceStarted = true;
            audioEngine.playCountdownBeep(true);
          }
        } else if (!raceStarted) {
          raceStarted = true;
        }

        const raceElapsedMs = Math.max(0, elapsedSinceMount - 3000);

        // Read keyboard + mobile touch input
        const mob = mobileInputRef.current;
        const throttle = raceStarted
          ? Math.max(mob.throttle, keys['KeyW'] || keys['ArrowUp'] ? 1 : 0)
          : 0;
        const brake = raceStarted
          ? Math.max(mob.brake, keys['KeyS'] || keys['ArrowDown'] ? 1 : 0)
          : 0;
        const kbSteer =
          (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0) -
          (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0);
        const steer = raceStarted
          ? Math.abs(mob.steer) > 0.05
            ? mob.steer
            : kbSteer
          : 0;
        const handbrake = raceStarted && (mob.handbrake || Boolean(keys['Space']));

        physicsWorld.stepVehicle(
          'local',
          { throttle, brake, steer, handbrake },
          dt,
          sensitivityRef.current,
        );

        // Step AI rivals in solo mode
        if (!isMultiplayer && raceStarted) {
          const samples = trackBuilt.samples;
          for (const ai of aiOpponents) {
            const st = physicsWorld.getState(ai.id);
            if (!st) continue;
            // Advance waypoint target along track
            let targetIdx = ai.waypointCursor;
            for (let k = 0; k < 20; k++) {
              const s = samples[targetIdx % samples.length];
              const dist = Math.hypot(s.position.x - st.x, s.position.z - st.z);
              if (dist < 18) {
                targetIdx = (targetIdx + 1) % samples.length;
              } else {
                break;
              }
            }
            ai.waypointCursor = targetIdx;
            const aimSample = samples[(targetIdx + 6) % samples.length];
            const tx = aimSample.position.x + aimSample.right.x * ai.laneOffset;
            const tz = aimSample.position.z + aimSample.right.z * ai.laneOffset;
            const desiredYaw = Math.atan2(tx - st.x, tz - st.z);
            let yawDiff = desiredYaw - st.yaw;
            while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
            while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
            const aiSteer = THREE.MathUtils.clamp(yawDiff * 1.8, -1, 1);
            const aiThrottle = Math.abs(yawDiff) > 0.65 ? 0.55 : ai.targetSpeedFactor;
            physicsWorld.stepVehicle(
              ai.id,
              { throttle: aiThrottle, brake: 0, steer: aiSteer, handbrake: false },
              dt,
              1.0,
            );
          }
        }

        physicsWorld.stepWorld(dt);

        // Sync local vehicle mesh + telemetry
        const localState = physicsWorld.getState('local')!;
        localMesh.root.position.set(localState.x, localState.y, localState.z);
        localMesh.root.rotation.y = localState.yaw;
        localMesh.bodyGroup.rotation.x = localState.pitch;
        localMesh.bodyGroup.rotation.z = localState.roll;
        localMesh.brakeLightMaterial.emissiveIntensity = localState.isBraking ? 3.2 : 1.0;

        for (const w of localMesh.wheels) {
          if (w.isFront) w.pivot.rotation.y = localState.steerAngle;
          w.spinGroup.rotation.x = localState.wheelSpin;
        }

        if (localState.collisionImpulse > 0.15) {
          audioEngine.playCollision(localState.collisionImpulse);
        }
        audioEngine.updateTelemetry(
          localState.speedKmh,
          throttle,
          localState.isDrifting,
          localState.isBraking,
        );

        // Track distance & checkpoints
        if (raceStarted) {
          localTracker.distanceMeters += Math.hypot(localState.x - prevX, localState.z - prevZ);
          prevX = localState.x;
          prevZ = localState.z;
          const res = updateLapTracker(
            localTracker,
            localState.x,
            localState.z,
            trackBuilt.checkpoints,
            totalLaps,
            raceElapsedMs,
            trackBuilt.totalLength,
          );
          if (res.raceFinished && !finishDispatched) {
            finishDispatched = true;
            audioEngine.playFinishFanfare();
          }
        }

        // Sync AI meshes & trackers
        for (const ai of aiOpponents) {
          const st = physicsWorld.getState(ai.id);
          if (!st) continue;
          ai.bundle.root.position.set(st.x, st.y, st.z);
          ai.bundle.root.rotation.y = st.yaw;
          ai.bundle.bodyGroup.rotation.x = st.pitch;
          ai.bundle.bodyGroup.rotation.z = st.roll;
          for (const w of ai.bundle.wheels) {
            if (w.isFront) w.pivot.rotation.y = st.steerAngle;
            w.spinGroup.rotation.x = st.wheelSpin;
          }
          if (raceStarted) {
            updateLapTracker(
              ai.tracker,
              st.x,
              st.z,
              trackBuilt.checkpoints,
              totalLaps,
              raceElapsedMs,
              trackBuilt.totalLength,
            );
          }
        }

        // Sync & Interpolate Remote Multiplayer Vehicles
        if (isMultiplayer) {
          const remoteMap = remoteRacersRef.current;
          // Remove disconnected
          for (const [sid, entry] of remoteBundles.entries()) {
            if (!remoteMap.has(sid)) {
              scene.remove(entry.bundle.root);
              entry.bundle.dispose();
              remoteBundles.delete(sid);
            }
          }
          // Add / interpolate connected
          for (const [sid, r] of remoteMap.entries()) {
            let entry = remoteBundles.get(sid);
            if (!entry) {
              const rSpec = getVehicleById(r.vehicleId);
              const bundle = buildVehicleMesh(
                rSpec,
                {
                  paintColor: r.paintColor,
                  wheelColor: r.wheelColor,
                  wheelStyle: r.wheelStyle,
                  spoiler: r.spoiler,
                  accessories: r.accessories,
                  decal: r.decal,
                },
                isSoftwareGl,
              );
              bundle.root.position.set(r.x, 0.02, r.z);
              bundle.root.rotation.y = r.yaw;
              scene.add(bundle.root);
              entry = {
                bundle,
                smoothX: r.x,
                smoothZ: r.z,
                smoothYaw: r.yaw,
                wheelSpin: 0,
              };
              remoteBundles.set(sid, entry);
            }

            const alpha = 1 - Math.exp(-14 * dt);
            entry.smoothX += (r.x - entry.smoothX) * alpha;
            entry.smoothZ += (r.z - entry.smoothZ) * alpha;

            let dYaw = r.yaw - entry.smoothYaw;
            while (dYaw > Math.PI) dYaw -= Math.PI * 2;
            while (dYaw < -Math.PI) dYaw += Math.PI * 2;
            entry.smoothYaw += dYaw * alpha;
            entry.wheelSpin += ((r.speedKmh / 3.6) / 0.38) * dt;

            entry.bundle.root.position.set(entry.smoothX, 0.02, entry.smoothZ);
            entry.bundle.root.rotation.y = entry.smoothYaw;
            for (const w of entry.bundle.wheels) {
              if (w.isFront) w.pivot.rotation.y = r.steerAngle;
              w.spinGroup.rotation.x = entry.wheelSpin;
            }
          }
        }

        // Camera Choreography (Chase, Hood, Cockpit) with smooth exponential damping + speed FOV
        const fwdX = Math.sin(localState.yaw);
        const fwdZ = Math.cos(localState.yaw);
        const mode = cameraModeRef.current;

        const targetFov = mode === 'chase' ? 62 + Math.min(16, localState.speedKmh * 0.055) : 72;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
          camera.updateProjectionMatrix();
        }

        if (mode === 'chase') {
          const distBack = 7.4 + Math.min(1.6, localState.speedKmh * 0.005);
          _targetPos.set(
            localState.x - fwdX * distBack,
            localState.y + 2.85,
            localState.z - fwdZ * distBack,
          );
          _targetLook.set(
            localState.x + fwdX * 6.0,
            localState.y + 1.0,
            localState.z + fwdZ * 6.0,
          );
          const camDamp = 1 - Math.exp(-11 * dt);
          _camPos.lerp(_targetPos, camDamp);
          _camLook.lerp(_targetLook, 1 - Math.exp(-15 * dt));
        } else if (mode === 'hood') {
          _camPos.set(
            localState.x + fwdX * 0.9,
            localState.y + 1.25,
            localState.z + fwdZ * 0.9,
          );
          _camLook.set(
            localState.x + fwdX * 22,
            localState.y + 0.95,
            localState.z + fwdZ * 22,
          );
        } else {
          // Cockpit / First-person driving view
          _camPos.set(
            localState.x + fwdX * 0.15,
            localState.y + 1.08,
            localState.z + fwdZ * 0.15,
          );
          _camLook.set(
            localState.x + fwdX * 25,
            localState.y + 1.0,
            localState.z + fwdZ * 25,
          );
        }

        camera.position.copy(_camPos);
        camera.lookAt(_camLook);

        renderer.render(scene, camera);

        // Network telemetry emission (~25 Hz)
        if (isMultiplayer && onSendNetRef.current && now - lastNetEmitMs >= 40) {
          lastNetEmitMs = now;
          onSendNetRef.current({
            x: localState.x,
            y: localState.y,
            z: localState.z,
            yaw: localState.yaw,
            vx: localState.vx,
            vz: localState.vz,
            steerAngle: localState.steerAngle,
            speedKmh: localState.speedKmh,
            currentLap: localTracker.currentLap,
            nextCheckpoint: localTracker.nextCheckpoint,
            totalProgress: localTracker.totalProgressScore,
            finished: localTracker.finished,
            finishTimeMs: localTracker.finishTimeMs ?? 0,
            bestLapMs: localTracker.bestLapMs ?? 0,
            distanceMeters: Math.round(localTracker.distanceMeters),
          });
        }

        // Throttled HUD updates (~15 Hz) to prevent React re-renders per frame
        if (now - lastHudEmitMs >= 65) {
          lastHudEmitMs = now;

          const standings: RacerTelemetrySnapshot[] = [];
          if (!isMultiplayer) {
            const entries = [
              {
                sessionId: 'local',
                username: playerName,
                vehicleId,
                x: localState.x,
                z: localState.z,
                yaw: localState.yaw,
                tracker: localTracker,
                isLocal: true,
              },
              ...aiOpponents.map((ai) => {
                const st = physicsWorld!.getState(ai.id);
                return {
                  sessionId: ai.id,
                  username: ai.name,
                  vehicleId: ai.vehicleId,
                  x: st?.x ?? 0,
                  z: st?.z ?? 0,
                  yaw: st?.yaw ?? 0,
                  tracker: ai.tracker,
                  isLocal: false,
                };
              }),
            ];

            entries.sort((a, b) => {
              if (a.tracker.finished && b.tracker.finished) {
                return (a.tracker.finishTimeMs ?? 0) - (b.tracker.finishTimeMs ?? 0);
              }
              if (a.tracker.finished) return -1;
              if (b.tracker.finished) return 1;
              return b.tracker.totalProgressScore - a.tracker.totalProgressScore;
            });

            entries.forEach((e, idx) => {
              standings.push({
                sessionId: e.sessionId,
                username: e.username,
                vehicleId: e.vehicleId,
                x: e.x,
                z: e.z,
                yaw: e.yaw,
                currentLap: e.tracker.currentLap,
                position: idx + 1,
                finished: e.tracker.finished,
                finishTimeMs: e.tracker.finishTimeMs,
                bestLapMs: e.tracker.bestLapMs,
                isLocal: e.isLocal,
              });
            });
          } else {
            standings.push({
              sessionId: 'local',
              username: playerName,
              vehicleId,
              x: localState.x,
              z: localState.z,
              yaw: localState.yaw,
              currentLap: localTracker.currentLap,
              position: 1,
              finished: localTracker.finished,
              finishTimeMs: localTracker.finishTimeMs,
              bestLapMs: localTracker.bestLapMs,
              isLocal: true,
            });
            for (const r of remoteRacersRef.current.values()) {
              standings.push({
                sessionId: r.sessionId,
                username: r.username,
                vehicleId: r.vehicleId,
                x: r.x,
                z: r.z,
                yaw: r.yaw,
                currentLap: r.currentLap,
                position: r.position,
                finished: r.finished,
                finishTimeMs: r.finishTimeMs || null,
                bestLapMs: r.bestLapMs || null,
                isLocal: false,
              });
            }
            standings.sort((a, b) => a.position - b.position);
          }

          const localStanding = standings.find((s) => s.isLocal);
          const pos = localStanding?.position ?? 1;

          onHudRef.current({
            countdownText,
            speedKmh: localState.speedKmh,
            currentLap: localTracker.currentLap,
            totalLaps,
            position: pos,
            totalRacers: standings.length,
            raceTimeMs: raceElapsedMs,
            currentLapTimeMs: Math.max(0, raceElapsedMs - localTracker.lapStartMs),
            bestLapMs: localTracker.bestLapMs,
            isDrifting: localState.isDrifting,
            racers: standings,
          });

          if (finishDispatched) {
            finishDispatched = false;
            onFinishedRef.current({
              position: pos,
              finishTimeMs: localTracker.finishTimeMs ?? raceElapsedMs,
              bestLapMs: localTracker.bestLapMs ?? raceElapsedMs,
              lapsCompleted: totalLaps,
              distanceMeters: Math.round(localTracker.distanceMeters),
              standings,
            });
          }
        }

        if (isSoftwareGl) afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
      };

      frameId = requestAnimationFrame(tick);

      return () => {
        window.removeEventListener('resize', onResize);
        for (const d of trackBuilt.disposables) d.dispose();
        localMesh.dispose();
        for (const ai of aiOpponents) ai.bundle.dispose();
        for (const rb of remoteBundles.values()) rb.bundle.dispose();
      };
    }

    let extraCleanup: (() => void) | undefined;
    bootstrap().then((cleanup) => {
      extraCleanup = cleanup;
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      audioEngine.stopRaceAudio();
      extraCleanup?.();
      physicsWorld?.dispose();
      renderer?.dispose();
    };
  }, [
    trackId,
    vehicleId,
    customization,
    totalLaps,
    playerName,
    isMultiplayer,
    localGridSlot,
    graphicsQuality,
    mobileInputRef,
    remoteRacersRef,
    actionRef,
  ]);

  return (
    <div
      ref={mountRef}
      className="w-full h-full relative select-none"
      aria-label="3D Racing Viewport"
    />
  );
}
