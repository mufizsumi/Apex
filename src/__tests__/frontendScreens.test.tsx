import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MainMenu } from '../components/MainMenu.tsx';
import { TrackSelectScreen } from '../components/TrackSelectScreen.tsx';
import { GarageScreen } from '../components/GarageScreen.tsx';
import { SettingsScreen } from '../components/SettingsScreen.tsx';
import { RaceScreen } from '../components/RaceScreen.tsx';
import { useGameStore } from '../store/gameStore.ts';

// Stub 3D WebGL viewports cleanly in jsdom without skipping real component behavior
vi.mock('../game/showroomViewport.tsx', () => ({
  ShowroomViewport: ({ vehicleId }: { vehicleId: string }) => (
    <div data-testid="showroom-viewport">3D Showroom: {vehicleId}</div>
  ),
}));

vi.mock('../game/raceViewport.tsx', async () => {
  const React = await import('react');
  return {
    RaceViewport: ({
      trackId,
      playerName,
      onReady,
      mobileInputRef,
    }: {
      trackId: string;
      playerName: string;
      onReady?: () => void;
      mobileInputRef?: { current: { steer: number } };
    }) => {
      React.useEffect(() => {
        onReady?.();
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      return (
        <div data-testid="race-viewport">
          3D Race: {trackId} - {playerName}
          <output data-testid="steer-input">{mobileInputRef?.current.steer ?? 0}</output>
        </div>
      );
    },
  };
});

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  useGameStore.setState({
    screen: 'menu',
    selectedVehicleId: 'apex-gt',
    selectedTrackId: 'city-circuit',
    selectedLaps: 3,
    firebaseUser: null,
    playerState: null,
    activeRace: null,
  });
});

describe('Game Screens & UI Controls', () => {
  it('renders MainMenu navigation and navigates to Track Select and Garage', () => {
    render(<MainMenu />);
    expect(screen.getByText('APEX VELOCITY')).toBeInTheDocument();
    expect(screen.getByTestId('showroom-viewport')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Play Now/i }));
    expect(useGameStore.getState().screen).toBe('tracks');
  });

  it('allows selecting tracks and lap counts and launching a solo race', () => {
    render(<TrackSelectScreen />);
    fireEvent.click(screen.getByText('Redrock Desert Loop'));
    expect(useGameStore.getState().selectedTrackId).toBe('desert-highway');

    fireEvent.click(screen.getByRole('button', { name: '5' }));
    expect(useGameStore.getState().selectedLaps).toBe(5);

    fireEvent.click(screen.getByRole('button', { name: /Launch Race/i }));
    expect(useGameStore.getState().screen).toBe('race');
    expect(useGameStore.getState().activeRace?.trackId).toBe('desert-highway');
    expect(useGameStore.getState().activeRace?.totalLaps).toBe(5);
  });

  it('displays vehicle specs and unlocks/purchase states in GarageScreen', () => {
    render(<GarageScreen />);
    expect(screen.getByRole('heading', { name: 'Apex GT-R4' })).toBeInTheDocument();
    expect(screen.getByText('Max Speed')).toBeInTheDocument();
    expect(screen.getByText('Grip')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Spectre GP-26'));
    expect(screen.getByText('820 kg')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign In to Purchase/i })).toBeInTheDocument();
  });

  it('updates audio, graphics, camera, and mobile control settings in SettingsScreen', () => {
    render(<SettingsScreen />);
    fireEvent.click(screen.getByRole('button', { name: /Audio Enabled/i }));
    expect(useGameStore.getState().settings.muted).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Cockpit Cam' }));
    expect(useGameStore.getState().settings.defaultCamera).toBe('cockpit');

    fireEvent.click(screen.getByRole('button', { name: 'Always Show' }));
    expect(useGameStore.getState().settings.mobileControls).toBe('always');
  });

  it('renders RaceScreen HUD and mobile touch controls when enabled', async () => {
    useGameStore.setState({
      screen: 'race',
      activeRace: {
        trackId: 'city-circuit',
        totalLaps: 3,
        isMultiplayer: false,
        localGridSlot: 0,
      },
      settings: {
        ...useGameStore.getState().settings,
        mobileControls: 'always',
        defaultCamera: 'chase',
      },
    });
    render(<RaceScreen />);
    expect(screen.getByTestId('race-viewport')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'GAS' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'BRAKE' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'DRIFT' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Steer Left' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Steer Right' })).toBeInTheDocument();
    expect(screen.getByText('KM/H')).toBeInTheDocument();
  });

  it('shows a drag steering wheel in cockpit view and resets steering on release', async () => {
    useGameStore.setState({
      screen: 'race',
      activeRace: {
        trackId: 'city-circuit',
        totalLaps: 3,
        isMultiplayer: false,
        localGridSlot: 0,
      },
      settings: {
        ...useGameStore.getState().settings,
        defaultCamera: 'cockpit',
        mobileControls: 'always',
      },
    });
    render(<RaceScreen />);

    const steeringWheel = await screen.findByRole('button', { name: 'Steering wheel' });
    expect(screen.queryByRole('button', { name: 'Steer Left' })).not.toBeInTheDocument();

    fireEvent.pointerDown(steeringWheel, { pointerId: 1, clientX: 100 });
    fireEvent.pointerMove(steeringWheel, { pointerId: 1, clientX: 50 });
    expect(Number(screen.getByTestId('steer-input').textContent)).toBeGreaterThan(0);

    fireEvent.pointerUp(steeringWheel, { pointerId: 1 });
    expect(Number(screen.getByTestId('steer-input').textContent)).toBe(0);
  });
});
