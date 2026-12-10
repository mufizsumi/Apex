import { useEffect } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { AuthScreen } from './components/AuthScreen.tsx';
import { CustomizeScreen } from './components/CustomizeScreen.tsx';
import { GarageScreen } from './components/GarageScreen.tsx';
import { LeaderboardScreen } from './components/LeaderboardScreen.tsx';
import { MainMenu } from './components/MainMenu.tsx';
import { MultiplayerScreen } from './components/MultiplayerScreen.tsx';
import { ProfileScreen } from './components/ProfileScreen.tsx';
import { RaceScreen } from './components/RaceScreen.tsx';
import { SettingsScreen } from './components/SettingsScreen.tsx';
import { TrackSelectScreen } from './components/TrackSelectScreen.tsx';
import { auth, authFetch } from './lib/firebase.ts';
import { audioEngine } from './game/audioEngine.ts';
import { useGameStore, type FullPlayerState } from './store/gameStore.ts';

export default function App() {
  const {
    screen,
    settings,
    setAuthReady,
    setFirebaseUser,
    setPlayerState,
    setSelectedVehicleId,
  } = useGameStore();

  useEffect(() => {
    audioEngine.setVolumes(settings.sfxVolume, settings.musicVolume, settings.muted);
  }, [settings.sfxVolume, settings.musicVolume, settings.muted]);

  useEffect(() => {
    const unlock = () => {
      audioEngine.init();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (user) {
        try {
          const res = await authFetch('/api/profile/sync', {
            method: 'POST',
            body: JSON.stringify({
              username: user.displayName || undefined,
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as FullPlayerState;
            setPlayerState(data);
            if (data.ownedVehicles.length > 0 && !data.ownedVehicles.includes(useGameStore.getState().selectedVehicleId)) {
              setSelectedVehicleId(data.ownedVehicles[0]);
            }
          }
        } catch (err) {
          console.error('Profile sync failed:', err);
        }
      } else {
        setPlayerState(null);
      }
    });

    return () => unsub();
  }, [setAuthReady, setFirebaseUser, setPlayerState, setSelectedVehicleId]);

  switch (screen) {
    case 'auth':
      return <AuthScreen />;
    case 'tracks':
      return <TrackSelectScreen />;
    case 'garage':
      return <GarageScreen />;
    case 'customize':
      return <CustomizeScreen />;
    case 'multiplayer':
      return <MultiplayerScreen />;
    case 'race':
      return <RaceScreen />;
    case 'leaderboard':
      return <LeaderboardScreen />;
    case 'profile':
      return <ProfileScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'menu':
    default:
      return <MainMenu />;
  }
}
