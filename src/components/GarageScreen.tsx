import { useState } from 'react';
import { ArrowLeft, Check, Lock, Paintbrush, ShoppingCart } from 'lucide-react';
import { ShowroomViewport } from '../game/showroomViewport.tsx';
import { authFetch } from '../lib/firebase.ts';
import { VEHICLE_CATALOG } from '../shared/catalog.ts';
import { useGameStore, type FullPlayerState } from '../store/gameStore.ts';

const PREVIEW_SWATCHES = ['#EF4444', '#F59E0B', '#06B6D4', '#2563EB', '#10B981', '#F1F5F9', '#18181B'];

export function GarageScreen() {
  const {
    setScreen,
    firebaseUser,
    playerState,
    setPlayerState,
    selectedVehicleId,
    setSelectedVehicleId,
    settings,
    getCustomizationForVehicle,
  } = useGameStore();

  const [inspectId, setInspectId] = useState(selectedVehicleId);
  const [previewPaint, setPreviewPaint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const inspectedSpec = VEHICLE_CATALOG.find((v) => v.id === inspectId) ?? VEHICLE_CATALOG[0];
  const ownedIds = playerState?.ownedVehicles ?? ['apex-gt'];
  const isOwned = ownedIds.includes(inspectId);
  const isEquipped = selectedVehicleId === inspectId;
  const balance = playerState?.balance ?? 1500;

  const baseCustom = getCustomizationForVehicle(inspectId);
  const activeCustom = previewPaint ? { ...baseCustom, paintColor: previewPaint } : baseCustom;

  const handleSelectOrBuy = async () => {
    setFeedback(null);
    if (isOwned) {
      setSelectedVehicleId(inspectId);
      setFeedback({ type: 'success', text: `${inspectedSpec.name} selected for racing.` });
      return;
    }

    if (!firebaseUser) {
      setScreen('auth');
      return;
    }

    setBusy(true);
    try {
      const res = await authFetch('/api/shop/vehicle', {
        method: 'POST',
        body: JSON.stringify({ vehicleId: inspectId }),
      });
      const data = (await res.json()) as {
        error?: string;
        playerState?: FullPlayerState;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Purchase failed.');
      }
      if (data.playerState) {
        setPlayerState(data.playerState);
      }
      setSelectedVehicleId(inspectId);
      setFeedback({ type: 'success', text: `Unlocked and selected ${inspectedSpec.name}.` });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to purchase vehicle.',
      });
    } finally {
      setBusy(false);
    }
  };

  const specs = [
    { label: 'Max Speed', value: inspectedSpec.maxSpeed, unit: `${inspectedSpec.topSpeedKmh} km/h` },
    { label: 'Acceleration', value: inspectedSpec.acceleration, unit: `${inspectedSpec.acceleration}/100` },
    { label: 'Handling', value: inspectedSpec.handling, unit: `${inspectedSpec.handling}/100` },
    { label: 'Braking', value: inspectedSpec.braking, unit: `${inspectedSpec.braking}/100` },
    { label: 'Grip', value: inspectedSpec.grip, unit: `${inspectedSpec.grip}/100` },
  ];

  return (
    <div className="relative w-full h-screen overflow-hidden bg-[#090C11] text-slate-100 flex flex-col">
      {/* Live 3D Showroom Viewport */}
      <div className="absolute inset-0 z-0">
        <ShowroomViewport
          vehicleId={inspectId}
          customization={activeCustom}
          interactive={true}
          autoRotate={false}
          graphicsQuality={settings.graphicsQuality}
        />
      </div>

      {/* Header */}
      <header className="relative z-10 flex items-center justify-between gap-8 px-6 md:px-10 py-4 border-b border-white/10 bg-[#090C11]/85">
        <button
          onClick={() => setScreen('menu')}
          className="flex items-center gap-2 text-sm text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Menu
        </button>

        <h1 className="font-display text-lg font-bold tracking-wider text-white whitespace-nowrap">
          Vehicle Showroom
        </h1>

        <div className="flex items-center gap-4 shrink-0">
          <span className="font-mono-tabular text-sm font-semibold text-amber-400">
            {balance.toLocaleString()} CR
          </span>
          {isOwned && (
            <button
              onClick={() => {
                setSelectedVehicleId(inspectId);
                setScreen('customize');
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#161C28] border border-white/15 hover:border-white/30 text-xs font-medium text-white transition-colors cursor-pointer"
            >
              <Paintbrush className="w-3.5 h-3.5 text-amber-400" />
              Customize
            </button>
          )}
        </div>
      </header>

      {/* Main layout: Left Spec Panel + Bottom Vehicle Strip (Center 3D car stays unobstructed) */}
      <div className="relative z-10 flex-1 flex flex-col justify-between p-5 md:p-8 pointer-events-none">
        <div className="w-full max-w-sm bg-[#0D121B]/90 border border-white/10 rounded-xl p-5 pointer-events-auto space-y-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400 font-mono-tabular">
              <span>{inspectedSpec.category} Class</span>
              <span aria-hidden="true">·</span>
              <span>{inspectedSpec.massKg} kg</span>
              <span aria-hidden="true">·</span>
              <span className={isOwned ? 'text-emerald-400' : 'text-amber-400'}>
                {isOwned ? 'Owned' : `${inspectedSpec.price.toLocaleString()} CR`}
              </span>
            </div>
            <h2 className="font-display text-2xl font-bold text-white mt-0.5">{inspectedSpec.name}</h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">{inspectedSpec.description}</p>
          </div>

          {/* Color preview swatches */}
          <div>
            <div className="text-xs text-slate-400 mb-2">Preview Paint</div>
            <div className="flex items-center gap-2">
              {PREVIEW_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Preview color ${hex}`}
                  onClick={() => setPreviewPaint(hex)}
                  className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                    (previewPaint ?? baseCustom.paintColor) === hex
                      ? 'border-white scale-110'
                      : 'border-white/20 hover:scale-105'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          {/* Telemetry Spec Bars */}
          <div className="space-y-2.5 pt-1">
            {specs.map((s) => (
              <div key={s.label}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-300">{s.label}</span>
                  <span className="font-mono-tabular text-slate-400">{s.unit}</span>
                </div>
                <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-red-500 rounded-full transition-all duration-300"
                    style={{ width: `${s.value}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {feedback && (
            <div
              className={`p-2.5 rounded-lg text-xs border ${
                feedback.type === 'error'
                  ? 'bg-red-950/80 border-red-500/40 text-red-200'
                  : 'bg-emerald-950/80 border-emerald-500/40 text-emerald-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <button
            type="button"
            disabled={busy || (isOwned && isEquipped)}
            onClick={handleSelectOrBuy}
            className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              isOwned
                ? isEquipped
                  ? 'bg-emerald-700/60 text-emerald-100 cursor-default'
                  : 'bg-white text-slate-900 hover:bg-slate-200'
                : 'bg-red-600 hover:bg-red-500 text-white'
            } disabled:opacity-60`}
          >
            {isOwned ? (
              isEquipped ? (
                <>
                  <Check className="w-4 h-4" />
                  Selected Vehicle
                </>
              ) : (
                'Select Vehicle'
              )
            ) : (
              <>
                <ShoppingCart className="w-4 h-4" />
                {busy
                  ? 'Processing...'
                  : firebaseUser
                    ? `Purchase (${inspectedSpec.price.toLocaleString()} CR)`
                    : 'Sign In to Purchase'}
              </>
            )}
          </button>
        </div>

        {/* Bottom Dock Vehicle Selector */}
        <div className="pointer-events-auto mx-auto w-full max-w-5xl bg-[#0D121B]/90 border border-white/10 rounded-xl p-2.5 overflow-x-auto">
          <div className="flex items-stretch gap-2 min-w-max">
            {VEHICLE_CATALOG.map((v) => {
              const owned = ownedIds.includes(v.id);
              const active = inspectId === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    setInspectId(v.id);
                    setPreviewPaint(null);
                    setFeedback(null);
                  }}
                  className={`px-4 py-2.5 rounded-lg border text-left transition-colors min-w-[155px] cursor-pointer ${
                    active
                      ? 'bg-red-600/20 border-red-500 text-white'
                      : 'bg-[#131924] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-mono-tabular text-slate-400">
                    <span>{v.category}</span>
                    {!owned && <Lock className="w-3 h-3 text-amber-400" />}
                  </div>
                  <div className="font-display font-semibold text-sm text-white truncate mt-0.5">
                    {v.name}
                  </div>
                  <div className="text-xs font-mono-tabular text-amber-400 mt-0.5">
                    {owned ? (selectedVehicleId === v.id ? 'Equipped' : 'Owned') : `${v.price.toLocaleString()} CR`}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
