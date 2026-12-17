import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  EraId,
  GameProgressState,
  SpeciesEntry,
  UpgradeItem,
} from './types/paleo';
import {
  ERAS,
  FOSSIL_BONUS_IDS,
  STARTER_SPECIES,
} from './data/drumhellerSpecies';
import {
  GameCanvas,
  type GameCanvasHandle,
  type HudTelemetrySnapshot,
} from './components/GameCanvas';
import { HUD } from './components/HUD';
import { RealAudioEngine } from './engine/RealAudioEngine';

// Code-split heavy modals via React.lazy so zero extra 3D contexts or large UI stay mounted while exploring
const FieldGuideModal = lazy(() => import('./components/FieldGuideModal'));
const ModelStudioModal = lazy(() => import('./components/ModelStudioModal'));
const StrataMapModal = lazy(() => import('./components/StrataMapModal'));
const UpgradesModal = lazy(() => import('./components/UpgradesModal'));
const AudioSettingsModal = lazy(() => import('./components/AudioSettingsModal'));

type ActiveModal =
  | null
  | 'field_guide'
  | 'model_studio'
  | 'strata_map'
  | 'upgrades'
  | 'settings';

const STORAGE_KEY = 'strata_drumheller_progress_v1';

const DEFAULT_PROGRESS: GameProgressState = {
  xp: 60,
  scannedIds: [],
  excavatedFossilIds: [],
  discoveredPbdbSpecies: [],
  upgrades: {
    scout_boots: false,
    long_scanner: false,
    acoustic_lure: false,
    drone_cam: false,
  },
  inspectedCrashBeacon: false,
  usedStrataPortal: false,
};

function loadSavedProgress(): GameProgressState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<GameProgressState>;
    return {
      ...DEFAULT_PROGRESS,
      ...parsed,
      upgrades: {
        ...DEFAULT_PROGRESS.upgrades,
        ...(parsed.upgrades || {}),
      },
    };
  } catch {
    return DEFAULT_PROGRESS;
  }
}

const INITIAL_TELEMETRY: HudTelemetrySnapshot = {
  headingDeg: 180,
  stamina: 1,
  elevationMeters: 4.2,
  isUnderwater: false,
  isDroneMode: false,
  isScanning: false,
  scannerTarget: null,
  nearbyPrompt: null,
  compassCreatures: [],
  pointerLocked: false,
  playerCoords: [0, 4],
};

export default function App() {
  const canvasRef = useRef<GameCanvasHandle | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [era, setEra] = useState<EraId>('drumheller_park');
  const [progress, setProgress] = useState<GameProgressState>(loadSavedProgress);
  const [customBbSpecies, setCustomBbSpecies] = useState<SpeciesEntry[]>([]);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [telemetry, setTelemetry] = useState<HudTelemetrySnapshot>(INITIAL_TELEMETRY);
  const [toastMessage, setToastMessage] = useState<string | null>(
    'Crash landing survived on the Drumheller badlands rim. Inspect the flight beacon [F] or hold [E] to bio-scan nearby fauna.',
  );

  // Audio & Solar Cycle Settings
  const [masterVolume, setMasterVolume] = useState(() => RealAudioEngine.getMasterVolume());
  const [muted, setMuted] = useState(() => RealAudioEngine.isMuted());
  const [timeOfDay, setTimeOfDay] = useState(15.2); // Warm golden afternoon over Drumheller
  const [autoTimeCycle, setAutoTimeCycle] = useState(true);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 4600);
  }, []);

  // Persist expedition progress cleanly in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // ignore storage quota errors
    }
  }, [progress]);

  // Unified species database: 48 built-in + PBDB discovered + imported .bbmodel rigs
  const fullCatalog = useMemo(() => {
    const map = new Map<string, SpeciesEntry>();
    for (const sp of STARTER_SPECIES) map.set(sp.id, sp);
    for (const sp of progress.discoveredPbdbSpecies) map.set(sp.id, sp);
    for (const sp of customBbSpecies) map.set(sp.id, sp);
    return Array.from(map.values());
  }, [progress.discoveredPbdbSpecies, customBbSpecies]);

  // Global keyboard shortcuts ([G] Field Guide, [B] Model Studio, [M] Strata Map, [U] Upgrades, [H] Zen HUD, [Esc] Close)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        if (e.code === 'Escape') setActiveModal(null);
        return;
      }

      if (e.code === 'Escape') {
        setActiveModal(null);
        return;
      }
      if (e.code === 'KeyG') {
        e.preventDefault();
        setActiveModal((prev) => (prev === 'field_guide' ? null : 'field_guide'));
      } else if (e.code === 'KeyB') {
        e.preventDefault();
        setActiveModal((prev) => (prev === 'model_studio' ? null : 'model_studio'));
      } else if (e.code === 'KeyM') {
        e.preventDefault();
        setActiveModal((prev) => (prev === 'strata_map' ? null : 'strata_map'));
      } else if (e.code === 'KeyU') {
        e.preventDefault();
        setActiveModal((prev) => (prev === 'upgrades' ? null : 'upgrades'));
      } else if (e.code === 'KeyH' && !activeModal) {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal]);

  // Release pointer lock whenever opening a modal
  useEffect(() => {
    if (activeModal && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }, [activeModal]);

  const handleSpeciesScanned = useCallback(
    (species: SpeciesEntry) => {
      setProgress((prev) => {
        const already = prev.scannedIds.includes(species.id);
        const xpGain = already ? 15 : 85;
        showToast(
          already
            ? `Re-scanned ${species.speciesName} (${species.lengthMeters}m) · +${xpGain} XP`
            : `New Genus Logged: ${species.speciesName} (${species.clade}, ${species.lengthMeters}m) · +${xpGain} XP`,
        );
        return {
          ...prev,
          xp: prev.xp + xpGain,
          scannedIds: already ? prev.scannedIds : [...prev.scannedIds, species.id],
        };
      });
    },
    [showToast],
  );

  const handleFossilExcavated = useCallback(
    (fossilId: string) => {
      setProgress((prev) => {
        if (prev.excavatedFossilIds.includes(fossilId)) return prev;
        // Unlock next hidden bonus fossil genus into the Field Guide
        const nextBonusId = FOSSIL_BONUS_IDS.find(
          (id) => !prev.scannedIds.includes(id),
        );
        const bonusSp = nextBonusId
          ? STARTER_SPECIES.find((s) => s.id === nextBonusId)
          : null;

        showToast(
          bonusSp
            ? `Fossil Excavated! Unlocked hidden bonus genus ${bonusSp.speciesName} in Field Guide · +110 XP`
            : 'Amber Fossil Outcrop excavated · +75 Research XP',
        );

        return {
          ...prev,
          xp: prev.xp + (bonusSp ? 110 : 75),
          excavatedFossilIds: [...prev.excavatedFossilIds, fossilId],
          scannedIds: bonusSp
            ? [...prev.scannedIds, bonusSp.id]
            : prev.scannedIds,
        };
      });
    },
    [showToast],
  );

  const handleCrashBeaconInspected = useCallback(() => {
    setProgress((prev) => {
      if (prev.inspectedCrashBeacon) {
        showToast('Drumheller Survey Log: Geological rift detected along the eastern coulee ridge.');
        return prev;
      }
      showToast('Emergency Flight Beacon recovered! Drumheller Field Guide & +65 Research XP unlocked.');
      return {
        ...prev,
        xp: prev.xp + 65,
        inspectedCrashBeacon: true,
      };
    });
  }, [showToast]);

  const handleSelectEra = useCallback(
    (nextEra: EraId) => {
      setEra(nextEra);
      setProgress((prev) => ({ ...prev, usedStrataPortal: true }));
      showToast(`Entered ${ERAS[nextEra].name} (${ERAS[nextEra].ageMa})`);
    },
    [showToast],
  );

  const handleSpawnNearPlayer = useCallback(
    (species: SpeciesEntry) => {
      const res = canvasRef.current?.spawnSpeciesNearPlayer(species);
      if (res) showToast(res.message);
    },
    [showToast],
  );

  const handleAddPbdbSpecies = useCallback(
    (species: SpeciesEntry) => {
      setProgress((prev) => {
        if (prev.discoveredPbdbSpecies.some((s) => s.id === species.id)) {
          return prev;
        }
        return {
          ...prev,
          xp: prev.xp + 40,
          discoveredPbdbSpecies: [...prev.discoveredPbdbSpecies, species],
        };
      });
      showToast(`Added ${species.speciesName} from PBDB to Field Guide (+40 XP).`);
    },
    [showToast],
  );

  const handleImportBbmodel = useCallback(
    (species: SpeciesEntry) => {
      setCustomBbSpecies((prev) => [...prev, species]);
      setTimeout(() => {
        const res = canvasRef.current?.spawnSpeciesNearPlayer(species);
        if (res) showToast(res.message);
      }, 60);
    },
    [showToast],
  );

  const handlePurchaseUpgrade = useCallback(
    (item: UpgradeItem) => {
      setProgress((prev) => {
        if (prev.upgrades[item.id] || prev.xp < item.costXp) return prev;
        showToast(`Equipped ${item.name}! ${item.effectLabel}`);
        return {
          ...prev,
          xp: prev.xp - item.costXp,
          upgrades: {
            ...prev.upgrades,
            [item.id]: true,
          },
        };
      });
    },
    [showToast],
  );

  const handleToggleMute = useCallback(() => {
    RealAudioEngine.unlock();
    const next = !muted;
    RealAudioEngine.setMuted(next);
    setMuted(next);
  }, [muted]);

  const handleVolumeChange = useCallback((v: number) => {
    RealAudioEngine.unlock();
    RealAudioEngine.setMasterVolume(v);
    setMasterVolume(v);
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0f0d0b]">
      {/* Dedicated Full-Viewport 3D WebGL Canvas */}
      <GameCanvas
        ref={canvasRef}
        era={era}
        speciesCatalog={fullCatalog}
        scannedIds={progress.scannedIds}
        excavatedFossilIds={progress.excavatedFossilIds}
        upgrades={progress.upgrades}
        timeOfDay={timeOfDay}
        autoTimeCycle={autoTimeCycle}
        modalOpen={activeModal !== null}
        onHudUpdate={setTelemetry}
        onSpeciesScanned={handleSpeciesScanned}
        onFossilExcavated={handleFossilExcavated}
        onCrashBeaconInspected={handleCrashBeaconInspected}
        onPortalTriggered={handleSelectEra}
        onToast={showToast}
      />

      {/* Minimal High-Craft Gameplay HUD */}
      <HUD
        era={era}
        totalSpeciesCount={fullCatalog.length}
        progress={progress}
        telemetry={telemetry}
        dockCollapsed={dockCollapsed}
        muted={muted}
        toastMessage={toastMessage}
        onToggleDock={() => setDockCollapsed((c) => !c)}
        onToggleMute={handleToggleMute}
        onOpenFieldGuide={() => setActiveModal('field_guide')}
        onOpenModelStudio={() => setActiveModal('model_studio')}
        onOpenStrataMap={() => setActiveModal('strata_map')}
        onOpenUpgrades={() => setActiveModal('upgrades')}
        onOpenSettings={() => setActiveModal('settings')}
        onTriggerLure={() => {
          if (!progress.upgrades.acoustic_lure) {
            showToast('Unlock Bio-Acoustic Call Lure in Upgrades [U] first.');
            return;
          }
          const count = canvasRef.current?.triggerAcousticLure() ?? 0;
          showToast(
            count > 0
              ? `Acoustic Call Lure emitted — ${count} nearby fauna responding.`
              : 'Acoustic Call Lure emitted across the canyon.',
          );
        }}
        onToggleDrone={() => canvasRef.current?.toggleDroneMode()}
        onHoldScanStart={() => canvasRef.current?.setScanningButton(true)}
        onHoldScanEnd={() => canvasRef.current?.setScanningButton(false)}
        onInteractClick={() => canvasRef.current?.triggerInteract()}
      />

      {/* Code-Split Lazy UI Modals (unmounted completely during exploration to keep RAM minimal) */}
      <Suspense
        fallback={
          activeModal ? (
            <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/60 text-xs text-[#dcd4c6]">
              Loading field instrument...
            </div>
          ) : null
        }
      >
        {activeModal === 'field_guide' && (
          <FieldGuideModal
            catalog={fullCatalog}
            scannedIds={progress.scannedIds}
            activeEra={era}
            onClose={() => setActiveModal(null)}
            onSpawnNearPlayer={handleSpawnNearPlayer}
            onAddPbdbSpecies={handleAddPbdbSpecies}
          />
        )}

        {activeModal === 'model_studio' && (
          <ModelStudioModal
            activeEra={era}
            onClose={() => setActiveModal(null)}
            onImportAndSpawn={handleImportBbmodel}
          />
        )}

        {activeModal === 'strata_map' && (
          <StrataMapModal
            activeEra={era}
            catalog={fullCatalog}
            scannedIds={progress.scannedIds}
            onSelectEra={handleSelectEra}
            onClose={() => setActiveModal(null)}
          />
        )}

        {activeModal === 'upgrades' && (
          <UpgradesModal
            xp={progress.xp}
            upgrades={progress.upgrades}
            onPurchase={handlePurchaseUpgrade}
            onClose={() => setActiveModal(null)}
          />
        )}

        {activeModal === 'settings' && (
          <AudioSettingsModal
            catalog={fullCatalog}
            masterVolume={masterVolume}
            muted={muted}
            timeOfDay={timeOfDay}
            autoTimeCycle={autoTimeCycle}
            onVolumeChange={handleVolumeChange}
            onToggleMute={handleToggleMute}
            onTimeOfDayChange={(t) => {
              setAutoTimeCycle(false);
              setTimeOfDay(t);
            }}
            onToggleAutoTime={() => setAutoTimeCycle((a) => !a)}
            onClose={() => setActiveModal(null)}
          />
        )}
      </Suspense>
    </main>
  );
}
