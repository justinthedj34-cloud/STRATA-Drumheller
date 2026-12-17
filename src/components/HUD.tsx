import {
  BookOpen,
  Box,
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Map as MapIcon,
  Pickaxe,
  Radio,
  ScanSearch,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  Plane,
} from 'lucide-react';
import type {
  EraId,
  GameProgressState,
} from '../types/paleo';
import { ERAS } from '../data/drumhellerSpecies';
import type { HudTelemetrySnapshot } from './GameCanvas';

interface HUDProps {
  era: EraId;
  totalSpeciesCount: number;
  progress: GameProgressState;
  telemetry: HudTelemetrySnapshot;
  dockCollapsed: boolean;
  muted: boolean;
  toastMessage: string | null;
  onToggleDock: () => void;
  onToggleMute: () => void;
  onOpenFieldGuide: () => void;
  onOpenModelStudio: () => void;
  onOpenStrataMap: () => void;
  onOpenUpgrades: () => void;
  onOpenSettings: () => void;
  onTriggerLure: () => void;
  onToggleDrone: () => void;
  onHoldScanStart: () => void;
  onHoldScanEnd: () => void;
  onInteractClick: () => void;
}

const CARDINAL_LABELS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function formatCardinal(deg: number): string {
  const idx = Math.round(((deg % 360) / 45)) % 8;
  return CARDINAL_LABELS[idx];
}

export function HUD({
  era,
  totalSpeciesCount,
  progress,
  telemetry,
  dockCollapsed,
  muted,
  toastMessage,
  onToggleDock,
  onToggleMute,
  onOpenFieldGuide,
  onOpenModelStudio,
  onOpenStrataMap,
  onOpenUpgrades,
  onOpenSettings,
  onTriggerLure,
  onToggleDrone,
  onHoldScanStart,
  onHoldScanEnd,
  onInteractClick,
}: HUDProps) {
  const eraCfg = ERAS[era];
  const scannedCount = progress.scannedIds.length;
  const target = telemetry.scannerTarget;

  // Next active crash-site / expedition objective (shown cleanly in top-left subtitle line)
  const activeObjective = !progress.inspectedCrashBeacon
    ? 'Inspect crash-site flight beacon [F]'
    : scannedCount < 3
      ? `Bio-scan Drumheller fauna (${scannedCount}/3) [Hold E]`
      : progress.excavatedFossilIds.length < 1
        ? 'Excavate a glowing amber fossil outcrop [F]'
        : !progress.usedStrataPortal
          ? 'Traverse a Geological Strata Rift [M or Portal]'
          : 'Expand the Paleo Field Guide & discover PBDB taxa';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-5">
      {/* =================================================================
          TOP BAR: Minimal Title + Compass Ribbon + Compact Research Strip
         ================================================================= */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Formation Title & Active Expedition Objective */}
        <div className="pointer-events-auto bg-[#0f0d0b]/85 border border-white/10 rounded-lg px-4 py-2.5 max-w-md">
          <div className="flex items-baseline gap-2.5">
            <span className="font-display text-base font-semibold tracking-tight text-[#f5f0e6] whitespace-nowrap">
              STRATA: Drumheller
            </span>
            <span className="text-[#a89f91] text-xs" aria-hidden="true">
              ·
            </span>
            <span
              className="text-xs font-medium truncate"
              style={{ color: eraCfg.accentHex }}
            >
              {eraCfg.name}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs text-[#a89f91]">
            <span>{eraCfg.ageMa}</span>
            <span aria-hidden="true">/</span>
            <span className="truncate text-[#dcd4c6]">{activeObjective}</span>
          </div>
        </div>

        {/* Top-Center: Diegetic Fauna Compass Strip */}
        <div className="hidden md:flex flex-col items-center bg-[#0f0d0b]/85 border border-white/10 rounded-lg px-4 py-2 min-w-[300px]">
          <div className="flex items-center gap-3 text-xs text-[#a89f91] font-mono-tabular">
            <Compass className="w-3.5 h-3.5 text-[#eab354]" />
            <span className="text-[#f5f0e6] font-medium">
              {formatCardinal(telemetry.headingDeg)} {Math.round(telemetry.headingDeg)}°
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {telemetry.playerCoords[0]}m, {telemetry.playerCoords[1]}m
            </span>
            <span aria-hidden="true">·</span>
            <span>Elev {telemetry.elevationMeters}m</span>
          </div>

          {/* Relative directional ticks for closest 6 creatures */}
          <div className="relative mt-1.5 w-64 h-4 border-t border-white/10 overflow-hidden">
            {telemetry.compassCreatures.map((c) => {
              const clamped = Math.max(-75, Math.min(75, c.bearingDeg));
              const pct = ((clamped + 75) / 150) * 100;
              return (
                <div
                  key={c.uid}
                  className="absolute top-0.5 -translate-x-1/2 flex flex-col items-center"
                  style={{ left: `${pct}%` }}
                  title={`${c.genus} (${Math.round(c.distance)}m)`}
                >
                  <span
                    className={`block w-1.5 h-1.5 rotate-45 ${
                      c.scanned ? 'bg-[#63a375]' : 'bg-[#eab354]'
                    }`}
                  />
                </div>
              );
            })}
          </div>
          {telemetry.compassCreatures.length > 0 && (
            <div className="text-[11px] text-[#a89f91] font-mono-tabular truncate max-w-[280px]">
              Nearest: {telemetry.compassCreatures[0].genus} (
              {Math.round(telemetry.compassCreatures[0].distance)}m ·{' '}
              {telemetry.compassCreatures[0].scanned ? 'Logged' : 'Unscanned'})
            </div>
          )}
        </div>

        {/* Top-Right: Compact Research Progress (clean unboxed tabular text) */}
        <div className="pointer-events-auto bg-[#0f0d0b]/85 border border-white/10 rounded-lg px-4 py-2.5 text-right">
          <div className="flex items-center justify-end gap-3 text-xs font-mono-tabular">
            <span className="text-[#eab354] font-medium">
              {progress.xp} XP
            </span>
            <span className="text-[#a89f91]" aria-hidden="true">
              ·
            </span>
            <span className="text-[#f5f0e6]">
              {scannedCount} / {totalSpeciesCount} Scanned
            </span>
          </div>
          <div className="mt-1.5 w-36 h-1 bg-white/10 rounded-full overflow-hidden ml-auto">
            <div
              className="h-full bg-[#d9822b] transition-all duration-300"
              style={{
                width: `${Math.min(
                  100,
                  (scannedCount / Math.max(1, totalSpeciesCount)) * 100,
                )}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* =================================================================
          CENTER VIEWPORT: Diegetic Bio-Scanner Reticle & Interact Prompt
         ================================================================= */}
      <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
        {/* Subtle center aiming sight when scanning */}
        {telemetry.isScanning && (
          <div className="flex flex-col items-center">
            <Crosshair className="w-7 h-7 text-[#42e0c4]/80 stroke-[1.5]" />
            {!target && (
              <span className="mt-2 bg-[#0f0d0b]/85 border border-[#42e0c4]/30 rounded px-2.5 py-1 text-xs text-[#9be8db]">
                Aim at nearby creature to lock bio-scan
              </span>
            )}
          </div>
        )}

        {/* Tracked Diegetic Bio-Scanner Lock Bracket */}
        {target && (
          <div
            className="fixed -translate-x-1/2 -translate-y-1/2 bg-[#0f0d0b]/90 border border-[#42e0c4]/70 rounded-lg px-3.5 py-2.5 min-w-[210px] shadow-lg"
            style={{
              left: `${Math.min(82, Math.max(18, target.screenX * 100))}%`,
              top: `${Math.min(76, Math.max(20, target.screenY * 100))}%`,
            }}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="font-display text-sm font-semibold text-[#f5f0e6]">
                {target.species.speciesName}
              </span>
              <span className="text-[11px] font-mono-tabular text-[#42e0c4]">
                {Math.round(target.distance)}m
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-[#a89f91]">
              {target.species.clade} · {target.species.lengthMeters}m ·{' '}
              {target.species.diet.replace('_', ' ')}
            </div>
            <div className="mt-2 w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#42e0c4] transition-[width] duration-75"
                style={{ width: `${Math.round(target.progress * 100)}%` }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px] font-mono-tabular">
              <span className="text-[#9be8db]">
                {target.alreadyScanned ? 'Re-scanning specimen' : 'Analyzing bio-signature'}
              </span>
              <span className="text-[#f5f0e6]">
                {Math.round(target.progress * 100)}%
              </span>
            </div>
          </div>
        )}
      </div>

      {/* =================================================================
          BOTTOM AREA: Contextual Prompt + Toast + Collapsible Control Dock
         ================================================================= */}
      <div className="flex flex-col items-center gap-2.5">
        {/* Contextual [F] Interaction Prompt */}
        {telemetry.nearbyPrompt && (
          <button
            type="button"
            onClick={onInteractClick}
            className="pointer-events-auto flex items-center gap-3 bg-[#17130f]/95 hover:bg-[#221c15] border border-[#eab354]/60 rounded-lg px-4 py-2 text-left transition-colors"
          >
            <Pickaxe className="w-4 h-4 text-[#eab354] shrink-0" />
            <div>
              <div className="text-xs font-semibold text-[#f5f0e6]">
                {telemetry.nearbyPrompt.label}
              </div>
              <div className="text-[11px] text-[#a89f91]">
                {telemetry.nearbyPrompt.sublabel}
              </div>
            </div>
          </button>
        )}

        {/* Toast feedback */}
        {toastMessage && (
          <div className="bg-[#17130f]/95 border border-[#d9822b]/50 rounded-lg px-4 py-2 text-xs text-[#f5f0e6] max-w-lg text-center">
            {toastMessage}
          </div>
        )}

        {/* Stamina bar (only visible when below 99%) */}
        {telemetry.stamina < 0.99 && (
          <div className="w-44 h-1.5 bg-[#0f0d0b]/85 border border-white/10 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#eab354] transition-[width] duration-75"
              style={{ width: `${Math.round(telemetry.stamina * 100)}%` }}
            />
          </div>
        )}

        {/* Collapsible Zen-Mode Toggle + Unified Bottom Dock */}
        <div className="pointer-events-auto flex flex-col items-center">
          <button
            type="button"
            onClick={onToggleDock}
            className="flex items-center gap-1.5 bg-[#0f0d0b]/85 hover:bg-[#1c1814] border border-white/10 border-b-0 rounded-t-md px-3 py-1 text-[11px] text-[#a89f91] hover:text-[#f5f0e6] transition-colors whitespace-nowrap"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Show Controls [H]</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Hide Controls [H]</span>
              </>
            )}
          </button>

          {!dockCollapsed && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 bg-[#0f0d0b]/90 border border-white/10 rounded-lg px-3 py-2 max-w-[96vw]">
              {/* Hold Bio-Scanner Button */}
              <button
                type="button"
                onPointerDown={onHoldScanStart}
                onPointerUp={onHoldScanEnd}
                onPointerLeave={onHoldScanEnd}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  telemetry.isScanning
                    ? 'bg-[#42e0c4]/25 text-[#9be8db] border border-[#42e0c4]/50'
                    : 'bg-white/5 hover:bg-white/10 text-[#f5f0e6] border border-transparent'
                }`}
              >
                <ScanSearch className="w-3.5 h-3.5 text-[#42e0c4]" />
                <span>Scan [E]</span>
              </button>

              {/* Acoustic Call Lure */}
              <button
                type="button"
                onClick={onTriggerLure}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  progress.upgrades.acoustic_lure
                    ? 'bg-white/5 hover:bg-white/10 text-[#f5f0e6]'
                    : 'bg-white/[0.02] text-[#70685d] hover:text-[#a89f91]'
                }`}
                title="Emit acoustic call lure"
              >
                <Radio className="w-3.5 h-3.5 text-[#eab354]" />
                <span>Lure [Q]</span>
              </button>

              {/* Aerial Survey Drone */}
              <button
                type="button"
                onClick={onToggleDrone}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  telemetry.isDroneMode
                    ? 'bg-[#d9822b]/25 text-[#f5d093] border border-[#d9822b]/50'
                    : progress.upgrades.drone_cam
                      ? 'bg-white/5 hover:bg-white/10 text-[#f5f0e6]'
                      : 'bg-white/[0.02] text-[#70685d] hover:text-[#a89f91]'
                }`}
                title="Toggle Aerial Survey Drone camera"
              >
                <Plane className="w-3.5 h-3.5 text-[#d9822b]" />
                <span>Drone [V]</span>
              </button>

              <span className="h-4 w-px bg-white/10 mx-0.5 hidden sm:inline-block" />

              {/* Paleo Field Guide */}
              <button
                type="button"
                onClick={onOpenFieldGuide}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#d9822b] hover:bg-[#e58f38] text-[#0f0d0b] transition-colors whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Field Guide [G]</span>
              </button>

              {/* Blockbench Model Studio */}
              <button
                type="button"
                onClick={onOpenModelStudio}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-white/5 hover:bg-white/10 text-[#f5f0e6] transition-colors whitespace-nowrap shrink-0"
              >
                <Box className="w-3.5 h-3.5 text-[#eab354]" />
                <span>Model Studio [B]</span>
              </button>

              {/* Strata Map / Era Switcher */}
              <button
                type="button"
                onClick={onOpenStrataMap}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-white/5 hover:bg-white/10 text-[#f5f0e6] transition-colors whitespace-nowrap shrink-0"
              >
                <MapIcon className="w-3.5 h-3.5 text-[#63a375]" />
                <span>Strata Map [M]</span>
              </button>

              {/* Upgrades Shop */}
              <button
                type="button"
                onClick={onOpenUpgrades}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-white/5 hover:bg-white/10 text-[#f5f0e6] transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#eab354]" />
                <span>Upgrades [U]</span>
              </button>

              {/* Audio & Settings */}
              <button
                type="button"
                onClick={onOpenSettings}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-white/5 hover:bg-white/10 text-[#f5f0e6] transition-colors whitespace-nowrap shrink-0"
                title="Settings & Audio Pack Manager"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#a89f91]" />
                <span className="hidden sm:inline">Settings</span>
              </button>

              <button
                type="button"
                onClick={onToggleMute}
                className="flex items-center justify-center p-1.5 rounded-md bg-white/5 hover:bg-white/10 text-[#dcd4c6] transition-colors shrink-0"
                title={muted ? 'Unmute audio' : 'Mute audio'}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              >
                {muted ? (
                  <VolumeX className="w-4 h-4 text-[#a89f91]" />
                ) : (
                  <Volume2 className="w-4 h-4 text-[#eab354]" />
                )}
              </button>
            </div>
          )}

          {!dockCollapsed && (
            <div className="mt-1 text-[11px] text-[#a89f91]/90 bg-[#0f0d0b]/70 px-3 py-0.5 rounded">
              WASD Move · Shift Sprint · Space Jump · Drag or Double-Click to Orbit · Scroll Zoom
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
