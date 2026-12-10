import { useState } from 'react';
import { ArrowLeft, Check, Lock, Save, ShoppingBag } from 'lucide-react';
import { ShowroomViewport } from '../game/showroomViewport.tsx';
import type { VehicleCustomizationConfig } from '../game/vehicleBuilder.ts';
import { authFetch } from '../lib/firebase.ts';
import { CUSTOMIZATION_CATALOG, getVehicleById, type CustomizationItem } from '../shared/catalog.ts';
import { useGameStore, type FullPlayerState } from '../store/gameStore.ts';

type CategoryTab = CustomizationItem['itemType'];

const TABS: Array<{ id: CategoryTab; label: string }> = [
  { id: 'paint', label: 'Paint' },
  { id: 'wheel_style', label: 'Wheels' },
  { id: 'wheel_color', label: 'Wheel Finish' },
  { id: 'spoiler', label: 'Spoilers' },
  { id: 'decal', label: 'Decals' },
  { id: 'accessory', label: 'Aero Kit' },
];

export function CustomizeScreen() {
  const {
    setScreen,
    firebaseUser,
    playerState,
    setPlayerState,
    selectedVehicleId,
    settings,
    getCustomizationForVehicle,
  } = useGameStore();

  const initial = getCustomizationForVehicle(selectedVehicleId);
  const [draft, setDraft] = useState<VehicleCustomizationConfig>(initial);
  const [activeTab, setActiveTab] = useState<CategoryTab>('paint');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const vehicle = getVehicleById(selectedVehicleId);
  const unlockedSet = new Set(playerState?.unlockedItems ?? []);
  const balance = playerState?.balance ?? 1500;

  const isItemOwned = (item: CustomizationItem) =>
    item.price === 0 || unlockedSet.has(`${item.itemType}:${item.id}`);

  const getCurrentValue = (type: CategoryTab): string => {
    switch (type) {
      case 'paint':
        return draft.paintColor;
      case 'wheel_color':
        return draft.wheelColor;
      case 'wheel_style':
        return draft.wheelStyle;
      case 'spoiler':
        return draft.spoiler;
      case 'decal':
        return draft.decal;
      case 'accessory':
        return draft.accessories;
    }
  };

  const applyValue = (type: CategoryTab, value: string) => {
    setDraft((prev) => {
      switch (type) {
        case 'paint':
          return { ...prev, paintColor: value };
        case 'wheel_color':
          return { ...prev, wheelColor: value };
        case 'wheel_style':
          return { ...prev, wheelStyle: value };
        case 'spoiler':
          return { ...prev, spoiler: value };
        case 'decal':
          return { ...prev, decal: value };
        case 'accessory':
          return { ...prev, accessories: value };
      }
    });
  };

  const handleUnlockItem = async (item: CustomizationItem) => {
    if (!firebaseUser) {
      setScreen('auth');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/shop/customization', {
        method: 'POST',
        body: JSON.stringify({ itemId: item.id }),
      });
      const data = (await res.json()) as { error?: string; playerState?: FullPlayerState };
      if (!res.ok) throw new Error(data.error || 'Unlock failed.');
      if (data.playerState) setPlayerState(data.playerState);
      applyValue(item.itemType, item.value);
      setFeedback({ type: 'success', text: `Unlocked ${item.name}.` });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to unlock item.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBuild = async () => {
    if (!firebaseUser) {
      setScreen('auth');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/garage/customize', {
        method: 'PUT',
        body: JSON.stringify({
          vehicleId: selectedVehicleId,
          ...draft,
        }),
      });
      const data = (await res.json()) as { error?: string; playerState?: FullPlayerState };
      if (!res.ok) throw new Error(data.error || 'Save failed.');
      if (data.playerState) setPlayerState(data.playerState);
      setFeedback({ type: 'success', text: `Saved build for ${vehicle.name}.` });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save build.',
      });
    } finally {
      setBusy(false);
    }
  };

  const tabItems = CUSTOMIZATION_CATALOG.filter((c) => c.itemType === activeTab);
  const currentTabValue = getCurrentValue(activeTab);

  return (
    <div className="relative w-full h-screen overflow-hidden bg-[#090C11] text-slate-100 flex flex-col">
      <div className="absolute inset-0 z-0">
        <ShowroomViewport
          vehicleId={selectedVehicleId}
          customization={draft}
          interactive={true}
          autoRotate={false}
          graphicsQuality={settings.graphicsQuality}
        />
      </div>

      <header className="relative z-10 flex items-center justify-between gap-8 px-6 md:px-10 py-4 border-b border-white/10 bg-[#090C11]/85">
        <button
          onClick={() => setScreen('menu')}
          className="flex items-center gap-2 text-sm text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Menu
        </button>

        <h1 className="font-display text-lg font-bold tracking-wider text-white whitespace-nowrap">
          Customize · {vehicle.name}
        </h1>

        <div className="flex items-center gap-4 shrink-0">
          <span className="font-mono-tabular text-sm font-semibold text-amber-400">
            {balance.toLocaleString()} CR
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={handleSaveBuild}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save Build
          </button>
        </div>
      </header>

      <div className="relative z-10 flex-1 flex flex-col justify-end p-5 md:p-8 pointer-events-none">
        <div className="pointer-events-auto mx-auto w-full max-w-4xl bg-[#0D121B]/92 border border-white/10 rounded-xl p-4 space-y-4">
          {feedback && (
            <div
              className={`px-3 py-2 rounded-lg text-xs border ${
                feedback.type === 'error'
                  ? 'bg-red-950/80 border-red-500/40 text-red-200'
                  : 'bg-emerald-950/80 border-emerald-500/40 text-emerald-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === t.id
                    ? 'bg-red-600 text-white'
                    : 'bg-[#141A24] text-slate-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {tabItems.map((item) => {
              const owned = isItemOwned(item);
              const active = currentTabValue === item.value;
              const isSwatch = item.itemType === 'paint' || item.itemType === 'wheel_color';

              return (
                <div
                  key={item.id}
                  className={`p-3 rounded-lg border transition-colors flex flex-col justify-between gap-2 ${
                    active
                      ? 'bg-red-600/15 border-red-500'
                      : 'bg-[#131924] border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {isSwatch && (
                        <span
                          className="w-4 h-4 rounded-full border border-white/25 shrink-0"
                          style={{ backgroundColor: item.value }}
                        />
                      )}
                      <span className="text-xs font-medium text-white truncate">{item.name}</span>
                    </div>
                    {!owned && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
                  </div>

                  {owned ? (
                    <button
                      type="button"
                      onClick={() => applyValue(item.itemType, item.value)}
                      className={`w-full py-1.5 px-2 rounded text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-600/30 text-emerald-200'
                          : 'bg-white/10 hover:bg-white/20 text-white'
                      }`}
                    >
                      {active ? (
                        <>
                          <Check className="w-3 h-3" />
                          Applied
                        </>
                      ) : (
                        'Equip'
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleUnlockItem(item)}
                      className="w-full py-1.5 px-2 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    >
                      <ShoppingBag className="w-3 h-3" />
                      {item.price} CR
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
