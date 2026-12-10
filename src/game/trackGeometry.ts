import * as THREE from 'three';
import type { TrackSpec } from '../shared/catalog.ts';

export interface TrackSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  distanceAlong: number;
  t: number;
}

export interface CheckpointData {
  index: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  width: number;
  distanceAlong: number;
}

export interface TrackBuildResult {
  group: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  samples: TrackSample[];
  checkpoints: CheckpointData[];
  totalLength: number;
  roadWidth: number;
  wallSegments: Array<{ ax: number; az: number; bx: number; bz: number; nx: number; nz: number }>;
  getStartingGridSlot: (slotIndex: number) => {
    x: number;
    y: number;
    z: number;
    yaw: number;
  };
  disposables: Array<{ dispose: () => void }>;
}

function createAsphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#20242c';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle aggregate grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 26 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Edge white lines
  ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
  ctx.fillRect(14, 0, 10, 512);
  ctx.fillRect(488, 0, 10, 512);

  // Center dashed line
  ctx.fillStyle = 'rgba(245, 158, 11, 0.72)';
  for (let y = 0; y < 512; y += 64) {
    ctx.fillRect(252, y + 8, 8, 34);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createCurbTexture(colorA: string, colorB: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const stripeH = 64;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.fillRect(0, i * stripeH, 128, stripeH);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createCheckeredTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const size = 16;
  for (let y = 0; y < 64; y += size) {
    for (let x = 0; x < 256; x += size) {
      const dark = ((x / size) + (y / size)) % 2 === 0;
      ctx.fillStyle = dark ? '#0F172A' : '#F8FAFC';
      ctx.fillRect(x, y, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createTrackCurve(spec: TrackSpec): THREE.CatmullRomCurve3 {
  const pts = spec.waypoints.map((w) => new THREE.Vector3(w.x, w.y, w.z));
  return new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.45);
}

export function buildTrackCheckpoints(spec: TrackSpec, count = 10): {
  curve: THREE.CatmullRomCurve3;
  totalLength: number;
  checkpoints: CheckpointData[];
} {
  const curve = createTrackCurve(spec);
  const totalLength = curve.getLength();
  const up = new THREE.Vector3(0, 1, 0);
  const checkpoints: CheckpointData[] = [];

  for (let i = 0; i < count; i++) {
    const t = i / count;
    const position = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    checkpoints.push({
      index: i,
      position,
      tangent,
      right,
      width: spec.roadWidth,
      distanceAlong: t * totalLength,
    });
  }

  return { curve, totalLength, checkpoints };
}

export function buildTrackScene(
  spec: TrackSpec,
  maxAnisotropy: number,
): TrackBuildResult {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const curve = createTrackCurve(spec);
  const totalLength = curve.getLength();
  const up = new THREE.Vector3(0, 1, 0);

  const sampleCount = 320;
  const samples: TrackSample[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleCount;
    const position = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    samples.push({
      position,
      tangent,
      right,
      distanceAlong: t * totalLength,
      t,
    });
  }

  // Extended terrain ground
  const groundGeo = new THREE.PlaneGeometry(1800, 1800);
  const groundMat = new THREE.MeshStandardMaterial({
    color: spec.groundColor,
    roughness: 0.92,
    metalness: 0.02,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.y = -0.06;
  groundMesh.receiveShadow = true;
  group.add(groundMesh);
  disposables.push(groundGeo, groundMat);

  // Build continuous road ribbon + curbs + outer barriers
  const halfW = spec.roadWidth * 0.5;
  const curbW = 1.4;
  const wallOffset = halfW + curbW + 1.2;

  const roadPositions: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];

  const curbPositions: number[] = [];
  const curbUvs: number[] = [];
  const curbIndices: number[] = [];

  const barrierPositions: number[] = [];
  const barrierIndices: number[] = [];
  const wallSegments: Array<{ ax: number; az: number; bx: number; bz: number; nx: number; nz: number }> = [];

  for (let i = 0; i <= sampleCount; i++) {
    const s = samples[i % sampleCount];
    const vCoord = (i / sampleCount) * (totalLength / 18);

    // Road vertices (left, right)
    const lx = s.position.x - s.right.x * halfW;
    const lz = s.position.z - s.right.z * halfW;
    const rx = s.position.x + s.right.x * halfW;
    const rz = s.position.z + s.right.z * halfW;
    roadPositions.push(lx, 0.02, lz, rx, 0.02, rz);
    roadUvs.push(0, vCoord, 1, vCoord);

    // Curb vertices (left outer, left inner, right inner, right outer)
    const lox = s.position.x - s.right.x * (halfW + curbW);
    const loz = s.position.z - s.right.z * (halfW + curbW);
    const rox = s.position.x + s.right.x * (halfW + curbW);
    const roz = s.position.z + s.right.z * (halfW + curbW);
    curbPositions.push(lox, 0.035, loz, lx, 0.035, lz, rx, 0.035, rz, rox, 0.035, roz);
    const curbV = (i / sampleCount) * (totalLength / 7);
    curbUvs.push(0, curbV, 1, curbV, 0, curbV, 1, curbV);

    // Barrier wall ribbon (left & right vertical rails)
    const blx = s.position.x - s.right.x * wallOffset;
    const blz = s.position.z - s.right.z * wallOffset;
    const brx = s.position.x + s.right.x * wallOffset;
    const brz = s.position.z + s.right.z * wallOffset;
    barrierPositions.push(
      blx, 0, blz, blx, 1.35, blz,
      brx, 0, brz, brx, 1.35, brz,
    );

    if (i < sampleCount) {
      const base = i * 2;
      roadIndices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);

      const cBase = i * 4;
      curbIndices.push(cBase, cBase + 4, cBase + 1, cBase + 1, cBase + 4, cBase + 5);
      curbIndices.push(cBase + 2, cBase + 6, cBase + 3, cBase + 3, cBase + 6, cBase + 7);

      const bBase = i * 4;
      barrierIndices.push(bBase, bBase + 1, bBase + 4, bBase + 1, bBase + 5, bBase + 4);
      barrierIndices.push(bBase + 2, bBase + 6, bBase + 3, bBase + 3, bBase + 6, bBase + 7);

      const nextS = samples[(i + 1) % sampleCount];
      const nblx = nextS.position.x - nextS.right.x * wallOffset;
      const nblz = nextS.position.z - nextS.right.z * wallOffset;
      const nbrx = nextS.position.x + nextS.right.x * wallOffset;
      const nbrz = nextS.position.z + nextS.right.z * wallOffset;

      wallSegments.push({
        ax: blx,
        az: blz,
        bx: nblx,
        bz: nblz,
        nx: s.right.x,
        nz: s.right.z,
      });
      wallSegments.push({
        ax: brx,
        az: brz,
        bx: nbrx,
        bz: nbrz,
        nx: -s.right.x,
        nz: -s.right.z,
      });
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();

  const asphaltTex = createAsphaltTexture();
  asphaltTex.anisotropy = maxAnisotropy;
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.78,
    metalness: 0.08,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);
  disposables.push(roadGeo, roadMat, asphaltTex);

  const curbGeo = new THREE.BufferGeometry();
  curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbPositions, 3));
  curbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(curbUvs, 2));
  curbGeo.setIndex(curbIndices);
  curbGeo.computeVertexNormals();

  const curbTex = createCurbTexture(spec.curbColorA, spec.curbColorB);
  curbTex.anisotropy = maxAnisotropy;
  const curbMat = new THREE.MeshStandardMaterial({
    map: curbTex,
    roughness: 0.65,
    metalness: 0.05,
  });
  const curbMesh = new THREE.Mesh(curbGeo, curbMat);
  curbMesh.receiveShadow = true;
  group.add(curbMesh);
  disposables.push(curbGeo, curbMat, curbTex);

  const barrierGeo = new THREE.BufferGeometry();
  barrierGeo.setAttribute('position', new THREE.Float32BufferAttribute(barrierPositions, 3));
  barrierGeo.setIndex(barrierIndices);
  barrierGeo.computeVertexNormals();

  const barrierMat = new THREE.MeshStandardMaterial({
    color: spec.environmentType === 'city' ? '#334155' : '#64748B',
    roughness: 0.45,
    metalness: 0.65,
    side: THREE.DoubleSide,
  });
  const barrierMesh = new THREE.Mesh(barrierGeo, barrierMat);
  barrierMesh.castShadow = true;
  barrierMesh.receiveShadow = true;
  group.add(barrierMesh);
  disposables.push(barrierGeo, barrierMat);

  // Start / Finish Gantry & Checkered Line
  const startSample = samples[0];
  const gantryGroup = new THREE.Group();
  gantryGroup.position.copy(startSample.position);
  const startYaw = Math.atan2(startSample.tangent.x, startSample.tangent.z);
  gantryGroup.rotation.y = startYaw;

  const checkTex = createCheckeredTexture();
  checkTex.anisotropy = maxAnisotropy;
  const finishLineGeo = new THREE.PlaneGeometry(spec.roadWidth, 3.6);
  const finishLineMat = new THREE.MeshStandardMaterial({
    map: checkTex,
    roughness: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const finishLine = new THREE.Mesh(finishLineGeo, finishLineMat);
  finishLine.rotation.x = -Math.PI / 2;
  finishLine.position.y = 0.045;
  gantryGroup.add(finishLine);

  const pillarGeo = new THREE.BoxGeometry(0.9, 8.2, 0.9);
  const pillarMat = new THREE.MeshStandardMaterial({
    color: '#1E293B',
    roughness: 0.35,
    metalness: 0.8,
  });
  const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
  leftPillar.position.set(-(halfW + 1.4), 4.1, 0);
  leftPillar.castShadow = true;
  const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
  rightPillar.position.set(halfW + 1.4, 4.1, 0);
  rightPillar.castShadow = true;

  const beamGeo = new THREE.BoxGeometry(spec.roadWidth + 4.2, 1.8, 1.4);
  const beamMat = new THREE.MeshStandardMaterial({
    color: '#0F172A',
    roughness: 0.3,
    metalness: 0.75,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, 8.2, 0);
  beam.castShadow = true;

  const bannerGeo = new THREE.PlaneGeometry(spec.roadWidth + 2, 1.2);
  const bannerMat = new THREE.MeshStandardMaterial({
    map: checkTex,
    emissive: '#EF4444',
    emissiveIntensity: 0.25,
    side: THREE.DoubleSide,
  });
  const bannerFront = new THREE.Mesh(bannerGeo, bannerMat);
  bannerFront.position.set(0, 8.2, 0.72);
  const bannerBack = new THREE.Mesh(bannerGeo, bannerMat);
  bannerBack.position.set(0, 8.2, -0.72);
  bannerBack.rotation.y = Math.PI;

  gantryGroup.add(leftPillar, rightPillar, beam, bannerFront, bannerBack);
  group.add(gantryGroup);
  disposables.push(
    checkTex,
    finishLineGeo,
    finishLineMat,
    pillarGeo,
    pillarMat,
    beamGeo,
    beamMat,
    bannerGeo,
    bannerMat,
  );

  // Environment-specific instanced scenery (always safely outside track corridor)
  addEnvironmentScenery(spec, samples, wallOffset + 6, group, disposables);

  const { checkpoints } = buildTrackCheckpoints(spec, 10);

  const getStartingGridSlot = (slotIndex: number) => {
    const row = Math.floor(slotIndex / 2);
    const col = slotIndex % 2;
    // Place grid slots behind the finish line (t slightly < 1)
    const backMeters = 10 + row * 7.5;
    const t = ((totalLength - backMeters) % totalLength) / totalLength;
    const pos = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tan, up).normalize();
    const lateral = col === 0 ? -3.2 : 3.2;
    return {
      x: pos.x + right.x * lateral,
      y: 0.65,
      z: pos.z + right.z * lateral,
      yaw: Math.atan2(tan.x, tan.z),
    };
  };

  return {
    group,
    curve,
    samples,
    checkpoints,
    totalLength,
    roadWidth: spec.roadWidth,
    wallSegments,
    getStartingGridSlot,
    disposables,
  };
}

function isTooCloseToTrack(
  x: number,
  z: number,
  samples: TrackSample[],
  minDist: number,
): boolean {
  const minSq = minDist * minDist;
  for (let i = 0; i < samples.length; i += 3) {
    const dx = x - samples[i].position.x;
    const dz = z - samples[i].position.z;
    if (dx * dx + dz * dz < minSq) return true;
  }
  return false;
}

function addEnvironmentScenery(
  spec: TrackSpec,
  samples: TrackSample[],
  minClearance: number,
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>,
) {
  const dummy = new THREE.Object3D();

  // Track-side floodlight poles along the circuit
  const poleCount = 32;
  const poleGeo = new THREE.CylinderGeometry(0.14, 0.2, 9.5, 8);
  const poleMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.4,
    metalness: 0.7,
  });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, poleCount);

  const lampGeo = new THREE.BoxGeometry(1.4, 0.3, 0.6);
  const lampMat = new THREE.MeshStandardMaterial({
    color: '#F8FAFC',
    emissive: spec.environmentType === 'city' ? '#38BDF8' : '#FDE68A',
    emissiveIntensity: spec.environmentType === 'city' ? 1.8 : 0.7,
  });
  const lamps = new THREE.InstancedMesh(lampGeo, lampMat, poleCount);

  for (let i = 0; i < poleCount; i++) {
    const s = samples[Math.floor((i / poleCount) * samples.length)];
    const side = i % 2 === 0 ? 1 : -1;
    const offset = spec.roadWidth * 0.5 + 3.8;
    const px = s.position.x + s.right.x * offset * side;
    const pz = s.position.z + s.right.z * offset * side;
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);

    dummy.position.set(px, 4.75, pz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px - s.right.x * 0.6 * side, 9.4, pz - s.right.z * 0.6 * side);
    dummy.updateMatrix();
    lamps.setMatrixAt(i, dummy.matrix);
  }
  poles.instanceMatrix.needsUpdate = true;
  lamps.instanceMatrix.needsUpdate = true;
  poles.computeBoundingSphere();
  lamps.computeBoundingSphere();
  group.add(poles, lamps);
  disposables.push(poleGeo, poleMat, lampGeo, lampMat);

  if (spec.environmentType === 'city') {
    const count = 85;
    const bGeo = new THREE.BoxGeometry(1, 1, 1);
    const bMat = new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.35,
      metalness: 0.65,
    });
    const buildings = new THREE.InstancedMesh(bGeo, bMat, count);
    const palette = [
      new THREE.Color('#1E293B'),
      new THREE.Color('#0F172A'),
      new THREE.Color('#273449'),
      new THREE.Color('#1B263B'),
    ];
    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < 1000) {
      attempts++;
      const x = (Math.random() - 0.5) * 620 + 80;
      const z = (Math.random() - 0.5) * 520;
      if (isTooCloseToTrack(x, z, samples, minClearance + 14)) continue;
      const w = 14 + Math.random() * 20;
      const d = 14 + Math.random() * 20;
      const h = 24 + Math.random() * 75;
      dummy.position.set(x, h * 0.5 - 0.1, z);
      dummy.rotation.set(0, (Math.floor(Math.random() * 4) * Math.PI) / 2, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      buildings.setMatrixAt(placed, dummy.matrix);
      buildings.setColorAt(placed, palette[placed % palette.length]);
      placed++;
    }
    buildings.count = placed;
    buildings.instanceMatrix.needsUpdate = true;
    if (buildings.instanceColor) buildings.instanceColor.needsUpdate = true;
    buildings.computeBoundingSphere();
    group.add(buildings);
    disposables.push(bGeo, bMat);
  } else if (spec.environmentType === 'desert') {
    const count = 75;
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: '#A14E33',
      roughness: 0.88,
      metalness: 0.05,
    });
    const mesas = new THREE.InstancedMesh(rockGeo, rockMat, count);
    const palette = [
      new THREE.Color('#9A452C'),
      new THREE.Color('#B55A3A'),
      new THREE.Color('#7C3AED').lerp(new THREE.Color('#8B4513'), 0.9),
    ];
    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < 900) {
      attempts++;
      const x = (Math.random() - 0.5) * 760 + 100;
      const z = (Math.random() - 0.5) * 660;
      if (isTooCloseToTrack(x, z, samples, minClearance + 14)) continue;
      const s = 6 + Math.random() * 22;
      const h = 5 + Math.random() * 28;
      dummy.position.set(x, h * 0.35 - 0.5, z);
      dummy.rotation.set(Math.random() * 0.2, Math.random() * Math.PI, Math.random() * 0.2);
      dummy.scale.set(s, h, s * (0.7 + Math.random() * 0.6));
      dummy.updateMatrix();
      mesas.setMatrixAt(placed, dummy.matrix);
      mesas.setColorAt(placed, palette[placed % palette.length]);
      placed++;
    }
    mesas.count = placed;
    mesas.instanceMatrix.needsUpdate = true;
    if (mesas.instanceColor) mesas.instanceColor.needsUpdate = true;
    mesas.computeBoundingSphere();
    group.add(mesas);
    disposables.push(rockGeo, rockMat);
  } else {
    // Mountain Pass: alpine pine trees & granite peaks
    const treeCount = 140;
    const treeGeo = new THREE.ConeGeometry(2.8, 12, 7);
    const treeMat = new THREE.MeshStandardMaterial({
      color: '#1E4631',
      roughness: 0.85,
      metalness: 0.02,
    });
    const trees = new THREE.InstancedMesh(treeGeo, treeMat, treeCount);
    const treeColors = [
      new THREE.Color('#1B4332'),
      new THREE.Color('#2D6A4F'),
      new THREE.Color('#143628'),
    ];
    let placed = 0;
    let attempts = 0;
    while (placed < treeCount && attempts < 1400) {
      attempts++;
      const x = (Math.random() - 0.5) * 640 + 60;
      const z = (Math.random() - 0.5) * 580 - 20;
      if (isTooCloseToTrack(x, z, samples, minClearance + 5)) continue;
      const scale = 0.75 + Math.random() * 0.9;
      dummy.position.set(x, 5.5 * scale, z);
      dummy.rotation.set(0, Math.random() * Math.PI, 0);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      trees.setMatrixAt(placed, dummy.matrix);
      trees.setColorAt(placed, treeColors[placed % treeColors.length]);
      placed++;
    }
    trees.count = placed;
    trees.instanceMatrix.needsUpdate = true;
    if (trees.instanceColor) trees.instanceColor.needsUpdate = true;
    trees.computeBoundingSphere();
    group.add(trees);
    disposables.push(treeGeo, treeMat);

    // Distant alpine peaks
    const peakCount = 24;
    const peakGeo = new THREE.ConeGeometry(42, 95, 5);
    const peakMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      roughness: 0.9,
      metalness: 0.05,
    });
    const peaks = new THREE.InstancedMesh(peakGeo, peakMat, peakCount);
    for (let i = 0; i < peakCount; i++) {
      const angle = (i / peakCount) * Math.PI * 2;
      const rad = 320 + Math.random() * 140;
      dummy.position.set(Math.cos(angle) * rad + 70, 44, Math.sin(angle) * rad - 40);
      dummy.rotation.set(0, Math.random() * Math.PI, 0);
      const sc = 0.8 + Math.random() * 0.9;
      dummy.scale.set(sc, sc * (0.85 + Math.random() * 0.6), sc);
      dummy.updateMatrix();
      peaks.setMatrixAt(i, dummy.matrix);
    }
    peaks.instanceMatrix.needsUpdate = true;
    peaks.computeBoundingSphere();
    group.add(peaks);
    disposables.push(peakGeo, peakMat);
  }
}
