import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { getVehicleById } from '../shared/catalog.ts';
import { buildVehicleMesh, type VehicleCustomizationConfig } from './vehicleBuilder.ts';

interface ShowroomViewportProps {
  vehicleId: string;
  customization: VehicleCustomizationConfig;
  interactive?: boolean;
  autoRotate?: boolean;
  graphicsQuality?: 'low' | 'medium' | 'high';
}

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

export function ShowroomViewport({
  vehicleId,
  customization,
  interactive = true,
  autoRotate = true,
  graphicsQuality = 'high',
}: ShowroomViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const vehicleGroupRef = useRef<THREE.Group | null>(null);
  const currentCarBundleRef = useRef<ReturnType<typeof buildVehicleMesh> | null>(null);
  const isSoftGlRef = useRef(false);
  const requestRenderRef = useRef<() => void>(() => {});
  const controlsRef = useRef<OrbitControls | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    isSoftGlRef.current = isSoftwareGl;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090C11');
    scene.fog = new THREE.FogExp2('#090C11', 0.032);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 150);
    camera.position.set(4.8, 2.25, 5.4);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl && graphicsQuality !== 'low',
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    const dprCap = graphicsQuality === 'low' ? 1 : graphicsQuality === 'medium' ? 1.5 : 2;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, dprCap));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl && graphicsQuality !== 'low';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmrem.dispose();

    // 3-point studio lighting + softbox
    const hemi = new THREE.HemisphereLight('#94A3B8', '#0F172A', 0.55);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFF7ED', 1.8);
    keyLight.position.set(7, 10, 6);
    keyLight.castShadow = !isSoftwareGl && graphicsQuality !== 'low';
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    keyLight.shadow.camera.left = -6;
    keyLight.shadow.camera.right = 6;
    keyLight.shadow.camera.top = 6;
    keyLight.shadow.camera.bottom = -6;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#38BDF8', 0.9);
    rimLight.position.set(-7, 5, -6);
    scene.add(rimLight);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const overheadSoftbox = new THREE.RectAreaLight('#F8FAFC', 3.2, 8, 3);
      overheadSoftbox.position.set(0, 5.2, 0);
      overheadSoftbox.lookAt(0, 0, 0);
      scene.add(overheadSoftbox);
    }

    // Showroom Floor & Turntable Plinth
    const floorGeo = new THREE.PlaneGeometry(80, 80);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#0D1119',
      roughness: 0.42,
      metalness: 0.25,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    floor.receiveShadow = true;
    scene.add(floor);

    const plinthGeo = new THREE.CylinderGeometry(3.4, 3.6, 0.14, 48);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: '#161C28',
      roughness: 0.28,
      metalness: 0.72,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -0.07;
    plinth.receiveShadow = true;
    scene.add(plinth);

    const ringGeo = new THREE.RingGeometry(3.38, 3.46, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#EF4444',
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.005;
    scene.add(ring);

    const vehicleHolder = new THREE.Group();
    scene.add(vehicleHolder);
    vehicleGroupRef.current = vehicleHolder;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableZoom = interactive;
    controls.enableRotate = interactive;
    controls.minDistance = 3.6;
    controls.maxDistance = 9.5;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.46;
    controls.target.set(0, 0.7, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.autoRotate = !isSoftwareGl && autoRotate;
    controls.autoRotateSpeed = 0.9;
    controlsRef.current = controls;

    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;

    function afterDraw(cb: () => void) {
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

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };
    requestRenderRef.current = requestRender;

    // Continuous smooth turntable loop on GPU, on-demand on software WebGL
    let lastTime = performance.now();
    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (autoRotate && !isSoftwareGl && vehicleGroupRef.current) {
        vehicleGroupRef.current.rotation.y += dt * 0.28;
      }
      controls.update();
      renderer.render(scene, camera);
      if (!isSoftwareGl && autoRotate) {
        frameId = requestAnimationFrame(tick);
      }
    }

    controls.addEventListener('change', () => {
      if (isSoftwareGl || !autoRotate) requestRender();
    });

    if (isSoftwareGl || !autoRotate) {
      requestRender();
    } else {
      frameId = requestAnimationFrame(tick);
    }

    const onResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      plinthGeo.dispose();
      plinthMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      if (currentCarBundleRef.current) {
        currentCarBundleRef.current.dispose();
        currentCarBundleRef.current = null;
      }
      renderer.dispose();
    };
  }, [autoRotate, graphicsQuality, interactive]);

  // Rebuild vehicle mesh whenever vehicleId or customization changes without tearing down WebGL canvas
  useEffect(() => {
    const holder = vehicleGroupRef.current;
    if (!holder) return;

    if (currentCarBundleRef.current) {
      holder.remove(currentCarBundleRef.current.root);
      currentCarBundleRef.current.dispose();
      currentCarBundleRef.current = null;
    }

    const spec = getVehicleById(vehicleId);
    const bundle = buildVehicleMesh(spec, customization, isSoftGlRef.current);
    holder.add(bundle.root);
    currentCarBundleRef.current = bundle;
    requestRenderRef.current();
  }, [vehicleId, customization]);

  return (
    <div
      ref={mountRef}
      className="w-full h-full relative select-none"
      aria-label="3D Vehicle Showroom"
    />
  );
}
