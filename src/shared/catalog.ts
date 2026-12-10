export interface VehicleSpec {
  id: string;
  name: string;
  category: 'GT' | 'Hyper' | 'Electric' | 'Muscle' | 'Formula' | 'Rally';
  description: string;
  maxSpeed: number;     // 0 - 100 rating & km/h mapping
  topSpeedKmh: number;
  acceleration: number; // 0 - 100
  handling: number;     // 0 - 100
  braking: number;      // 0 - 100
  grip: number;         // 0 - 100
  massKg: number;
  price: number;
  defaultColor: string;
  bodyStyle: 'coupe' | 'hyper' | 'ev' | 'muscle' | 'formula' | 'rally';
}

export interface TrackWaypoint {
  x: number;
  y: number;
  z: number;
  width: number;
  banking?: number;
}

export interface TrackSpec {
  id: 'city-circuit' | 'desert-highway' | 'mountain-pass';
  name: string;
  environmentType: 'city' | 'desert' | 'mountain';
  description: string;
  lapsDefault: number;
  lengthMeters: number;
  roadWidth: number;
  skyColor: string;
  fogColor: string;
  groundColor: string;
  roadColor: string;
  curbColorA: string;
  curbColorB: string;
  waypoints: TrackWaypoint[];
}

export interface CustomizationItem {
  id: string;
  itemType: 'paint' | 'wheel_style' | 'wheel_color' | 'spoiler' | 'decal' | 'accessory';
  name: string;
  value: string;
  price: number;
}

export const VEHICLE_CATALOG: VehicleSpec[] = [
  {
    id: 'apex-gt',
    name: 'Apex GT-R4',
    category: 'GT',
    description: 'Balanced mid-engine grand tourer engineered for predictable cornering and crisp turn-in.',
    maxSpeed: 76,
    topSpeedKmh: 245,
    acceleration: 74,
    handling: 80,
    braking: 78,
    grip: 82,
    massKg: 1320,
    price: 0,
    defaultColor: '#EF4444',
    bodyStyle: 'coupe',
  },
  {
    id: 'nomad-rally',
    name: 'Nomad RSX',
    category: 'Rally',
    description: 'All-wheel-drive tarmac & gravel specialist with forgiving drift recovery and high grip.',
    maxSpeed: 72,
    topSpeedKmh: 232,
    acceleration: 82,
    handling: 85,
    braking: 80,
    grip: 92,
    massKg: 1240,
    price: 1200,
    defaultColor: '#F59E0B',
    bodyStyle: 'rally',
  },
  {
    id: 'titan-v8',
    name: 'Titan V8 Dominator',
    category: 'Muscle',
    description: 'Heavy supercharged V8 coupe delivering ferocious straight-line punch and smoky tail-slides.',
    maxSpeed: 84,
    topSpeedKmh: 268,
    acceleration: 86,
    handling: 68,
    braking: 72,
    grip: 70,
    massKg: 1580,
    price: 2400,
    defaultColor: '#3B82F6',
    bodyStyle: 'muscle',
  },
  {
    id: 'vortex-ev',
    name: 'Vortex E-Spec',
    category: 'Electric',
    description: 'Dual-motor torque-vectoring hyper-EV with instant launch acceleration and razor-sharp chassis.',
    maxSpeed: 86,
    topSpeedKmh: 278,
    acceleration: 96,
    handling: 84,
    braking: 86,
    grip: 88,
    massKg: 1490,
    price: 3800,
    defaultColor: '#06B6D4',
    bodyStyle: 'ev',
  },
  {
    id: 'phantom-rs',
    name: 'Phantom LM-9',
    category: 'Hyper',
    description: 'Active-aero carbon prototype built for relentless high-speed downforce and late braking.',
    maxSpeed: 94,
    topSpeedKmh: 305,
    acceleration: 90,
    handling: 90,
    braking: 92,
    grip: 91,
    massKg: 1180,
    price: 5500,
    defaultColor: '#E2E8F0',
    bodyStyle: 'hyper',
  },
  {
    id: 'spectre-f1',
    name: 'Spectre GP-26',
    category: 'Formula',
    description: 'Open-wheel track weapon with unmatched cornering G-force, instant steering, and apex precision.',
    maxSpeed: 98,
    topSpeedKmh: 325,
    acceleration: 95,
    handling: 98,
    braking: 98,
    grip: 97,
    massKg: 820,
    price: 8500,
    defaultColor: '#10B981',
    bodyStyle: 'formula',
  },
];

export const TRACK_CATALOG: TrackSpec[] = [
  {
    id: 'city-circuit',
    name: 'Meridian City Circuit',
    environmentType: 'city',
    description: 'Floodlit urban street circuit weaving past architectural towers, fast chicanes, and sweeping harbor straights.',
    lapsDefault: 3,
    lengthMeters: 1680,
    roadWidth: 18,
    skyColor: '#0B1324',
    fogColor: '#0B1324',
    groundColor: '#111827',
    roadColor: '#1F242E',
    curbColorA: '#EF4444',
    curbColorB: '#F8FAFC',
    waypoints: [
      { x: 0, y: 0, z: 0, width: 18 },
      { x: 0, y: 0, z: -90, width: 18 },
      { x: 35, y: 0, z: -155, width: 18 },
      { x: 115, y: 0, z: -175, width: 18 },
      { x: 185, y: 0, z: -135, width: 18 },
      { x: 205, y: 0, z: -55, width: 18 },
      { x: 155, y: 0, z: 5, width: 18 },
      { x: 175, y: 0, z: 85, width: 18 },
      { x: 120, y: 0, z: 145, width: 18 },
      { x: 35, y: 0, z: 135, width: 18 },
      { x: -5, y: 0, z: 80, width: 18 },
    ],
  },
  {
    id: 'desert-highway',
    name: 'Redrock Desert Loop',
    environmentType: 'desert',
    description: 'Blistering golden-hour canyon highway featuring flat-out straights and high-speed desert sweepers.',
    lapsDefault: 3,
    lengthMeters: 2150,
    roadWidth: 20,
    skyColor: '#C26D48',
    fogColor: '#B86A4A',
    groundColor: '#8B4F32',
    roadColor: '#29272B',
    curbColorA: '#F59E0B',
    curbColorB: '#1E293B',
    waypoints: [
      { x: 0, y: 0, z: 0, width: 20 },
      { x: 0, y: 0, z: -130, width: 20 },
      { x: 60, y: 0, z: -225, width: 20 },
      { x: 165, y: 0, z: -245, width: 20 },
      { x: 250, y: 0, z: -180, width: 20 },
      { x: 245, y: 0, z: -65, width: 20 },
      { x: 180, y: 0, z: 20, width: 20 },
      { x: 225, y: 0, z: 125, width: 20 },
      { x: 155, y: 0, z: 195, width: 20 },
      { x: 45, y: 0, z: 165, width: 20 },
      { x: -10, y: 0, z: 95, width: 20 },
    ],
  },
  {
    id: 'mountain-pass',
    name: 'Kurogane Alpine Pass',
    environmentType: 'mountain',
    description: 'Technical high-altitude mountain switchbacks bordered by pine forests, granite cliffs, and steel guardrails.',
    lapsDefault: 3,
    lengthMeters: 1850,
    roadWidth: 16,
    skyColor: '#4A759E',
    fogColor: '#668BAE',
    groundColor: '#2B3E34',
    roadColor: '#232830',
    curbColorA: '#06B6D4',
    curbColorB: '#F8FAFC',
    waypoints: [
      { x: 0, y: 0, z: 0, width: 16 },
      { x: 5, y: 0, z: -95, width: 16 },
      { x: -45, y: 0, z: -155, width: 16 },
      { x: -15, y: 0, z: -225, width: 16 },
      { x: 85, y: 0, z: -240, width: 16 },
      { x: 160, y: 0, z: -175, width: 16 },
      { x: 110, y: 0, z: -95, width: 16 },
      { x: 185, y: 0, z: -15, width: 16 },
      { x: 165, y: 0, z: 95, width: 16 },
      { x: 75, y: 0, z: 145, width: 16 },
      { x: 0, y: 0, z: 95, width: 16 },
    ],
  },
];

export const CUSTOMIZATION_CATALOG: CustomizationItem[] = [
  // Paints
  { id: 'paint-red', itemType: 'paint', name: 'Crimson Corsa', value: '#EF4444', price: 0 },
  { id: 'paint-amber', itemType: 'paint', name: 'Solar Amber', value: '#F59E0B', price: 0 },
  { id: 'paint-cyan', itemType: 'paint', name: 'Velocity Cyan', value: '#06B6D4', price: 0 },
  { id: 'paint-cobalt', itemType: 'paint', name: 'Cobalt Racing', value: '#2563EB', price: 250 },
  { id: 'paint-emerald', itemType: 'paint', name: 'British Emerald', value: '#10B981', price: 300 },
  { id: 'paint-obsidian', itemType: 'paint', name: 'Stealth Obsidian', value: '#18181B', price: 400 },
  { id: 'paint-pearl', itemType: 'paint', name: 'Arctic Pearl', value: '#F1F5F9', price: 350 },
  { id: 'paint-copper', itemType: 'paint', name: 'Burnt Copper', value: '#EA580C', price: 450 },

  // Wheel colors
  { id: 'wcolor-dark', itemType: 'wheel_color', name: 'Matte Graphite', value: '#1E293B', price: 0 },
  { id: 'wcolor-silver', itemType: 'wheel_color', name: 'Brushed Alloy', value: '#CBD5E1', price: 0 },
  { id: 'wcolor-gold', itemType: 'wheel_color', name: 'Forged Gold', value: '#D97706', price: 350 },
  { id: 'wcolor-bronze', itemType: 'wheel_color', name: 'Track Bronze', value: '#92400E', price: 300 },

  // Wheel styles
  { id: 'sport-5', itemType: 'wheel_style', name: '5-Spoke Sport', value: 'sport-5', price: 0 },
  { id: 'turbo-mesh', itemType: 'wheel_style', name: 'Turbo Multi-Mesh', value: 'turbo-mesh', price: 450 },
  { id: 'aero-disc', itemType: 'wheel_style', name: 'Aero Carbon Disc', value: 'aero-disc', price: 750 },

  // Spoilers
  { id: 'none', itemType: 'spoiler', name: 'Factory Lip', value: 'none', price: 0 },
  { id: 'gt-wing', itemType: 'spoiler', name: 'GT Carbon Wing', value: 'gt-wing', price: 0 },
  { id: 'swan-neck', itemType: 'spoiler', name: 'Swan-Neck Track Wing', value: 'swan-neck', price: 650 },
  { id: 'ducktail', itemType: 'spoiler', name: 'Aero Ducktail', value: 'ducktail', price: 400 },

  // Decals
  { id: 'decal-none', itemType: 'decal', name: 'Clean Paint', value: 'none', price: 0 },
  { id: 'racing-stripe', itemType: 'decal', name: 'Center Racing Stripe', value: 'racing-stripe', price: 0 },
  { id: 'apex-livery', itemType: 'decal', name: 'Apex Works Livery', value: 'apex-livery', price: 500 },
  { id: 'checkered-flank', itemType: 'decal', name: 'Motorsport Flank', value: 'checkered-flank', price: 600 },

  // Accessories
  { id: 'acc-none', itemType: 'accessory', name: 'Standard Aero', value: 'none', price: 0 },
  { id: 'front-splitter', itemType: 'accessory', name: 'Carbon Front Splitter', value: 'front-splitter', price: 450 },
  { id: 'roof-scoop', itemType: 'accessory', name: 'Endurance Roof Scoop', value: 'roof-scoop', price: 550 },
  { id: 'full-aero', itemType: 'accessory', name: 'Full Endurance Aero Kit', value: 'full-aero', price: 950 },
];

export function getVehicleById(id: string): VehicleSpec {
  return VEHICLE_CATALOG.find((v) => v.id === id) ?? VEHICLE_CATALOG[0];
}

export function getTrackById(id: string): TrackSpec {
  return TRACK_CATALOG.find((t) => t.id === id) ?? TRACK_CATALOG[0];
}

export function computeLevelFromXp(xp: number): { level: number; currentXp: number; nextLevelXp: number } {
  const safeXp = Math.max(0, Math.floor(xp));
  const level = Math.floor(Math.sqrt(safeXp / 250)) + 1;
  const currentThreshold = (level - 1) * (level - 1) * 250;
  const nextThreshold = level * level * 250;
  return {
    level,
    currentXp: safeXp - currentThreshold,
    nextLevelXp: nextThreshold - currentThreshold,
  };
}
