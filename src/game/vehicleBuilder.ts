import * as THREE from 'three';
import type { VehicleSpec } from '../shared/catalog.ts';

export interface VehicleCustomizationConfig {
  paintColor: string;
  wheelColor: string;
  wheelStyle: string;
  spoiler: string;
  accessories: string;
  decal: string;
}

export interface VehicleMeshBundle {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: Array<{
    pivot: THREE.Group;
    spinGroup: THREE.Group;
    isFront: boolean;
  }>;
  brakeLightMaterial: THREE.MeshStandardMaterial;
  paintMaterial: THREE.MeshPhysicalMaterial;
  dispose: () => void;
}

function createDecalTexture(baseHex: string, decal: string): THREE.CanvasTexture | null {
  if (decal === 'none') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  if (decal === 'racing-stripe') {
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(224, 0, 26, 512);
    ctx.fillRect(262, 0, 26, 512);
  } else if (decal === 'apex-livery') {
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.moveTo(0, 120);
    ctx.lineTo(512, 340);
    ctx.lineTo(512, 512);
    ctx.lineTo(0, 512);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.moveTo(0, 105);
    ctx.lineTo(512, 325);
    ctx.lineTo(512, 345);
    ctx.lineTo(0, 125);
    ctx.closePath();
    ctx.fill();
  } else if (decal === 'checkered-flank') {
    const sq = 24;
    for (let y = 320; y < 512; y += sq) {
      for (let x = 0; x < 512; x += sq) {
        if (((x / sq) + (y / sq)) % 2 === 0) {
          ctx.fillStyle = '#F8FAFC';
          ctx.fillRect(x, y, sq, sq);
        } else {
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(x, y, sq, sq);
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildVehicleMesh(
  spec: VehicleSpec,
  config: VehicleCustomizationConfig,
  isSoftwareGl = false,
): VehicleMeshBundle {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const disposables: Array<{ dispose: () => void }> = [];

  const decalTex = createDecalTexture(config.paintColor, config.decal);
  if (decalTex) disposables.push(decalTex);

  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: decalTex ? '#FFFFFF' : config.paintColor,
    map: decalTex ?? null,
    metalness: 0.72,
    roughness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const carbonMaterial = new THREE.MeshStandardMaterial({
    color: '#141820',
    roughness: 0.48,
    metalness: 0.35,
  });

  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: '#0F172A',
    roughness: 0.06,
    metalness: 0.1,
    transmission: isSoftwareGl ? 0 : 0.45,
    transparent: true,
    opacity: isSoftwareGl ? 0.78 : 0.92,
    ior: 1.5,
  });

  const chromeMaterial = new THREE.MeshStandardMaterial({
    color: '#CBD5E1',
    roughness: 0.18,
    metalness: 0.92,
  });

  const headlightMaterial = new THREE.MeshStandardMaterial({
    color: '#F8FAFC',
    emissive: '#E0F2FE',
    emissiveIntensity: 1.9,
    roughness: 0.1,
  });

  const brakeLightMaterial = new THREE.MeshStandardMaterial({
    color: '#991B1B',
    emissive: '#EF4444',
    emissiveIntensity: 1.1,
    roughness: 0.2,
  });

  const tireMaterial = new THREE.MeshStandardMaterial({
    color: '#111318',
    roughness: 0.88,
    metalness: 0.04,
  });

  const rimMaterial = new THREE.MeshStandardMaterial({
    color: config.wheelColor,
    roughness: 0.25,
    metalness: 0.88,
  });

  disposables.push(
    paintMaterial,
    carbonMaterial,
    glassMaterial,
    chromeMaterial,
    headlightMaterial,
    brakeLightMaterial,
    tireMaterial,
    rimMaterial,
  );

  const isFormula = spec.bodyStyle === 'formula';
  const isMuscle = spec.bodyStyle === 'muscle';
  const isHyper = spec.bodyStyle === 'hyper';
  const isRally = spec.bodyStyle === 'rally';

  // 1. Lower Undertray / Chassis Floor
  const floorGeo = new THREE.BoxGeometry(isFormula ? 1.5 : 1.92, 0.16, isFormula ? 4.5 : 4.25);
  const floorMesh = new THREE.Mesh(floorGeo, carbonMaterial);
  floorMesh.position.set(0, 0.34, 0);
  floorMesh.castShadow = true;
  bodyGroup.add(floorMesh);
  disposables.push(floorGeo);

  // 2. Sculpted Primary Body Profile (ExtrudeGeometry for sleek side silhouette)
  const bodyShape = new THREE.Shape();
  if (isFormula) {
    bodyShape.moveTo(-2.2, 0.2);
    bodyShape.lineTo(2.25, 0.12);
    bodyShape.lineTo(2.3, 0.32);
    bodyShape.lineTo(0.8, 0.62);
    bodyShape.lineTo(-0.9, 0.68);
    bodyShape.lineTo(-2.15, 0.56);
    bodyShape.closePath();
  } else if (isMuscle) {
    bodyShape.moveTo(-2.1, 0.28);
    bodyShape.lineTo(2.15, 0.28);
    bodyShape.lineTo(2.15, 0.72);
    bodyShape.lineTo(0.7, 0.78);
    bodyShape.lineTo(0.25, 1.18);
    bodyShape.lineTo(-1.1, 1.18);
    bodyShape.lineTo(-1.95, 0.84);
    bodyShape.lineTo(-2.12, 0.74);
    bodyShape.closePath();
  } else if (isRally) {
    bodyShape.moveTo(-2.0, 0.32);
    bodyShape.lineTo(2.05, 0.32);
    bodyShape.lineTo(2.05, 0.76);
    bodyShape.lineTo(0.72, 0.84);
    bodyShape.lineTo(0.15, 1.28);
    bodyShape.lineTo(-1.35, 1.26);
    bodyShape.lineTo(-1.98, 0.86);
    bodyShape.closePath();
  } else {
    // Sleek Coupe / Hyper / EV
    bodyShape.moveTo(-2.15, 0.25);
    bodyShape.lineTo(2.18, 0.22);
    bodyShape.lineTo(2.2, 0.54);
    bodyShape.lineTo(0.85, 0.72);
    bodyShape.lineTo(0.12, isHyper ? 1.06 : 1.14);
    bodyShape.lineTo(-1.05, isHyper ? 1.04 : 1.12);
    bodyShape.lineTo(-2.05, 0.74);
    bodyShape.closePath();
  }

  const extrudeW = isFormula ? 0.92 : 1.82;
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: extrudeW,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  bodyGeo.center();
  // Rotate so length is along +Z (forward = +Z)
  bodyGeo.rotateY(Math.PI / 2);
  const mainBody = new THREE.Mesh(bodyGeo, paintMaterial);
  mainBody.position.set(0, isFormula ? 0.56 : 0.72, 0);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  bodyGroup.add(mainBody);
  disposables.push(bodyGeo);

  // 3. Sidepods / Fender Flares
  const flareGeo = new THREE.BoxGeometry(isFormula ? 1.48 : 2.02, 0.34, isFormula ? 1.7 : 3.7);
  const flares = new THREE.Mesh(flareGeo, paintMaterial);
  flares.position.set(0, 0.5, isFormula ? -0.15 : 0);
  flares.castShadow = true;
  bodyGroup.add(flares);
  disposables.push(flareGeo);

  // 4. Tinted Canopy / Cockpit
  const cabinGeo = new THREE.BoxGeometry(
    isFormula ? 0.54 : 1.38,
    isFormula ? 0.3 : 0.38,
    isFormula ? 1.15 : 1.78,
  );
  const cabin = new THREE.Mesh(cabinGeo, glassMaterial);
  cabin.position.set(0, isFormula ? 0.8 : 1.06, isFormula ? -0.1 : -0.15);
  bodyGroup.add(cabin);
  disposables.push(cabinGeo);

  // 5. Front Grille & Splitter
  const splitterGeo = new THREE.BoxGeometry(
    isFormula ? 1.98 : 2.04,
    0.07,
    config.accessories === 'front-splitter' || config.accessories === 'full-aero' ? 0.65 : 0.38,
  );
  const splitter = new THREE.Mesh(splitterGeo, carbonMaterial);
  splitter.position.set(0, 0.28, isFormula ? 2.18 : 2.08);
  splitter.castShadow = true;
  bodyGroup.add(splitter);
  disposables.push(splitterGeo);

  // 6. Headlights (Pair)
  const hlGeo = new THREE.BoxGeometry(0.42, 0.11, 0.12);
  const hlLeft = new THREE.Mesh(hlGeo, headlightMaterial);
  hlLeft.position.set(-0.66, 0.58, isFormula ? 1.55 : 2.12);
  const hlRight = new THREE.Mesh(hlGeo, headlightMaterial);
  hlRight.position.set(0.66, 0.58, isFormula ? 1.55 : 2.12);
  bodyGroup.add(hlLeft, hlRight);
  disposables.push(hlGeo);

  // 7. Tail / Brake Light Bar
  const tlGeo = new THREE.BoxGeometry(isFormula ? 0.45 : 1.68, 0.1, 0.1);
  const tlMesh = new THREE.Mesh(tlGeo, brakeLightMaterial);
  tlMesh.position.set(0, 0.68, isFormula ? -2.22 : -2.14);
  bodyGroup.add(tlMesh);
  disposables.push(tlGeo);

  // 8. Dual Exhaust Pipes & Rear Diffuser
  const exhGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.25, 12);
  exhGeo.rotateX(Math.PI / 2);
  const exhLeft = new THREE.Mesh(exhGeo, chromeMaterial);
  exhLeft.position.set(-0.46, 0.36, -2.18);
  const exhRight = new THREE.Mesh(exhGeo, chromeMaterial);
  exhRight.position.set(0.46, 0.36, -2.18);
  bodyGroup.add(exhLeft, exhRight);
  disposables.push(exhGeo);

  // 9. Spoiler Variants
  if (config.spoiler !== 'none' || isFormula) {
    const wingW = config.spoiler === 'swan-neck' ? 2.06 : 1.88;
    const wingY = config.spoiler === 'ducktail' ? 0.94 : 1.24;
    const wingGeo = new THREE.BoxGeometry(wingW, 0.07, config.spoiler === 'ducktail' ? 0.22 : 0.38);
    const wingMesh = new THREE.Mesh(wingGeo, carbonMaterial);
    wingMesh.position.set(0, wingY, -1.96);
    wingMesh.rotation.x = config.spoiler === 'ducktail' ? -0.35 : -0.12;
    wingMesh.castShadow = true;
    bodyGroup.add(wingMesh);
    disposables.push(wingGeo);

    if (config.spoiler !== 'ducktail') {
      const strutGeo = new THREE.BoxGeometry(0.06, 0.38, 0.22);
      const strutL = new THREE.Mesh(strutGeo, carbonMaterial);
      strutL.position.set(-0.48, 1.05, -1.95);
      const strutR = new THREE.Mesh(strutGeo, carbonMaterial);
      strutR.position.set(0.48, 1.05, -1.95);
      const endplateGeo = new THREE.BoxGeometry(0.05, 0.26, 0.44);
      const endL = new THREE.Mesh(endplateGeo, paintMaterial);
      endL.position.set(-wingW * 0.5, wingY, -1.96);
      const endR = new THREE.Mesh(endplateGeo, paintMaterial);
      endR.position.set(wingW * 0.5, wingY, -1.96);
      bodyGroup.add(strutL, strutR, endL, endR);
      disposables.push(strutGeo, endplateGeo);
    }
  }

  // 10. Optional Roof Scoop / Full Aero Canards
  if (config.accessories === 'roof-scoop' || config.accessories === 'full-aero') {
    const scoopGeo = new THREE.BoxGeometry(0.42, 0.18, 0.72);
    const scoop = new THREE.Mesh(scoopGeo, carbonMaterial);
    scoop.position.set(0, isFormula ? 1.02 : 1.3, -0.3);
    bodyGroup.add(scoop);
    disposables.push(scoopGeo);
  }

  // 11. Four Articulated Wheels (Tire + Rim Style + Spoke Detail)
  const wheelRadius = 0.38;
  const wheelWidth = isFormula ? 0.34 : 0.28;
  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const rimBaseGeo = new THREE.CylinderGeometry(0.24, 0.24, wheelWidth + 0.02, 16);
  rimBaseGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(wheelWidth + 0.04, 0.42, 0.065);
  disposables.push(tireGeo, rimBaseGeo, spokeGeo);

  const trackX = isFormula ? 0.98 : 0.96;
  const frontZ = isFormula ? 1.48 : 1.38;
  const rearZ = isFormula ? -1.45 : -1.36;

  const wheelDefs = [
    { x: -trackX, z: frontZ, isFront: true },
    { x: trackX, z: frontZ, isFront: true },
    { x: -trackX, z: rearZ, isFront: false },
    { x: trackX, z: rearZ, isFront: false },
  ];

  const wheels: VehicleMeshBundle['wheels'] = [];
  for (const wd of wheelDefs) {
    const pivot = new THREE.Group();
    pivot.position.set(wd.x, wheelRadius, wd.z);

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMaterial);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimBaseGeo, rimMaterial);
    spinGroup.add(tire, rim);

    const spokeCount =
      config.wheelStyle === 'aero-disc' ? 2 : config.wheelStyle === 'turbo-mesh' ? 6 : 3;
    for (let s = 0; s < spokeCount; s++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMaterial);
      spoke.rotation.x = (s * Math.PI) / spokeCount;
      spinGroup.add(spoke);
    }

    pivot.add(spinGroup);
    root.add(pivot);
    wheels.push({ pivot, spinGroup, isFront: wd.isFront });
  }

  return {
    root,
    bodyGroup,
    wheels,
    brakeLightMaterial,
    paintMaterial,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
