import { create } from 'zustand';
import type { User } from 'firebase/auth';
import type { CameraMode } from '../game/raceViewport.tsx';
import type { VehicleCustomizationConfig } from '../game/vehicleBuilder.ts';
import { getVehicleById } from '../shared/catalog.ts';
import { audioEngine } from '../game/audioEngine.ts';

export type GameScreen =
  | 'menu'
  | 'auth'
  | 'tracks'
  | 'garage'
  | 'customize'
  | 'multiplayer'
  | 'race'
  | 'leaderboard'
  | 'profile'
  | 'settings';

export interface PlayerProfile {
  id: number;
  uid: string;
  email: string;
  username: string;
  avatarUrl: string;
  level: number;
  xp: number;
  createdAt: string;
}

export interface PlayerStatistics {
  playerId: number;
  racesPlayed: number;
  racesWon: number;
  racesLost: number;
  totalDistance: number;
  bestLapTime: number | null;
  totalRewards: number;
}

export interface SavedCustomization extends VehicleCustomizationConfig {
  vehicleId: string;
}

export interface WalletTransactionRow {
  id: number;
  amount: number;
  transactionType: string;
  description: string;
  createdAt: string;
}

export interface RaceHistoryRow {
  id: number;
  raceId: number;
  trackId: string;
  vehicleId: string;
  finishingPosition: number;
  finishTime: number;
  bestLapTime: number;
  lapsCompleted: number;
  reward: number;
  createdAt: string;
}

export interface FullPlayerState {
  profile: PlayerProfile;
  balance: number;
  statistics: PlayerStatistics;
  ownedVehicles: string[];
  customizations: SavedCustomization[];
  unlockedItems: string[];
  transactions: WalletTransactionRow[];
  raceHistory: RaceHistoryRow[];
}

export interface GameSettings {
  graphicsQuality: 'low' | 'medium' | 'high';
  sfxVolume: number;
  musicVolume: number;
  muted: boolean;
  controlSensitivity: number;
  defaultCamera: CameraMode;
  mobileControls: 'auto' | 'always' | 'off';
}

const SETTINGS_KEY = 'apex_velocity_settings_v1';

function loadSavedSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      return {
        graphicsQuality: parsed.graphicsQuality || 'high',
        sfxVolume: typeof parsed.sfxVolume === 'number' ? parsed.sfxVolume : 0.7,
        musicVolume: typeof parsed.musicVolume === 'number' ? parsed.musicVolume : 0.35,
        muted: Boolean(parsed.muted),
        controlSensitivity: typeof parsed.controlSensitivity === 'number' ? parsed.controlSensitivity : 1.0,
        defaultCamera: parsed.defaultCamera || 'chase',
        mobileControls: parsed.mobileControls || 'auto',
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    graphicsQuality: 'high',
    sfxVolume: 0.7,
    musicVolume: 0.35,
    muted: false,
    controlSensitivity: 1.0,
    defaultCamera: 'chase',
    mobileControls: 'auto',
  };
}

export interface ActiveRaceConfig {
  trackId: 'city-circuit' | 'desert-highway' | 'mountain-pass';
  totalLaps: number;
  isMultiplayer: boolean;
  localGridSlot: number;
}

interface GameStore {
  screen: GameScreen;
  authReady: boolean;
  firebaseUser: User | null;
  playerState: FullPlayerState | null;
  selectedVehicleId: string;
  selectedTrackId: 'city-circuit' | 'desert-highway' | 'mountain-pass';
  selectedLaps: number;
  activeRace: ActiveRaceConfig | null;
  settings: GameSettings;
  bannerError: string | null;
  bannerSuccess: string | null;

  setScreen: (screen: GameScreen) => void;
  setAuthReady: (ready: boolean) => void;
  setFirebaseUser: (user: User | null) => void;
  setPlayerState: (state: FullPlayerState | null) => void;
  setSelectedVehicleId: (id: string) => void;
  setSelectedTrackId: (id: 'city-circuit' | 'desert-highway' | 'mountain-pass') => void;
  setSelectedLaps: (laps: number) => void;
  startSoloRace: (trackId: 'city-circuit' | 'desert-highway' | 'mountain-pass', laps: number) => void;
  startMultiplayerRace: (config: ActiveRaceConfig) => void;
  updateSettings: (patch: Partial<GameSettings>) => void;
  setBanner: (type: 'error' | 'success', msg: string | null) => void;
  getCustomizationForVehicle: (vehicleId: string) => VehicleCustomizationConfig;
}

const initialSettings = loadSavedSettings();
audioEngine.setVolumes(initialSettings.sfxVolume, initialSettings.musicVolume, initialSettings.muted);

export const useGameStore = create<GameStore>((set, get) => ({
  screen: 'menu',
  authReady: false,
  firebaseUser: null,
  playerState: null,
  selectedVehicleId: 'apex-gt',
  selectedTrackId: 'city-circuit',
  selectedLaps: 3,
  activeRace: null,
  settings: initialSettings,
  bannerError: null,
  bannerSuccess: null,

  setScreen: (screen) => set({ screen, bannerError: null, bannerSuccess: null }),
  setAuthReady: (authReady) => set({ authReady }),
  setFirebaseUser: (firebaseUser) => set({ firebaseUser }),
  setPlayerState: (playerState) => set({ playerState }),
  setSelectedVehicleId: (selectedVehicleId) => set({ selectedVehicleId }),
  setSelectedTrackId: (selectedTrackId) => set({ selectedTrackId }),
  setSelectedLaps: (selectedLaps) => set({ selectedLaps }),

  startSoloRace: (trackId, totalLaps) =>
    set({
      selectedTrackId: trackId,
      selectedLaps: totalLaps,
      activeRace: {
        trackId,
        totalLaps,
        isMultiplayer: false,
        localGridSlot: 0,
      },
      screen: 'race',
    }),

  startMultiplayerRace: (config) =>
    set({
      activeRace: config,
      screen: 'race',
    }),

  updateSettings: (patch) =>
    set((state) => {
      const next = { ...state.settings, ...patch };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      audioEngine.setVolumes(next.sfxVolume, next.musicVolume, next.muted);
      return { settings: next };
    }),

  setBanner: (type, msg) =>
    set(type === 'error' ? { bannerError: msg, bannerSuccess: null } : { bannerSuccess: msg, bannerError: null }),

  getCustomizationForVehicle: (vehicleId) => {
    const saved = get().playerState?.customizations.find((c) => c.vehicleId === vehicleId);
    if (saved) {
      return {
        paintColor: saved.paintColor,
        wheelColor: saved.wheelColor,
        wheelStyle: saved.wheelStyle,
        spoiler: saved.spoiler,
        accessories: saved.accessories,
        decal: saved.decal,
      };
    }
    const spec = getVehicleById(vehicleId);
    return {
      paintColor: spec.defaultColor,
      wheelColor: '#1E293B',
      wheelStyle: 'sport-5',
      spoiler: 'gt-wing',
      accessories: 'none',
      decal: 'racing-stripe',
    };
  },
}));
