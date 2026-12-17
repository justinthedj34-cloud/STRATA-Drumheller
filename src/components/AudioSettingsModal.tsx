import { useState } from 'react';
import {
  Play,
  Sun,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { CustomAudioSlot, SpeciesEntry } from '../types/paleo';
import { ERA_LIST } from '../data/drumhellerSpecies';
import { RealAudioEngine } from '../engine/RealAudioEngine';

interface AudioSettingsModalProps {
  catalog: SpeciesEntry[];
  masterVolume: number;
  muted: boolean;
  timeOfDay: number;
  autoTimeCycle: boolean;
  onVolumeChange: (v: number) => void;
  onToggleMute: () => void;
  onTimeOfDayChange: (t: number) => void;
  onToggleAutoTime: () => void;
  onClose: () => void;
}

const GENERAL_AUDIO_SLOTS = [
  ...ERA_LIST.map((e) => ({
    key: `ambience:${e.id}`,
    label: `Biome Ambience · ${e.name}`,
  })),
  { key: 'sfx:footstep', label: 'Explorer · Gravel Footstep' },
  { key: 'sfx:excavate', label: 'Tool · Fossil Excavation' },
  { key: 'sfx:lure', label: 'Tool · Acoustic Call Lure' },
  { key: 'rig:ceratopsian', label: 'Clade Call · Ceratopsian Bellow' },
  { key: 'rig:theropod', label: 'Clade Call · Theropod Roar' },
  { key: 'rig:ornithopod', label: 'Clade Call · Hadrosaur Crest Honk' },
  { key: 'rig:sauropod', label: 'Clade Call · Sauropod Rumble' },
  { key: 'rig:marine_reptile', label: 'Clade Call · Marine Hydrophone' },
];

function formatHour(h: number): string {
  const hr = Math.floor(h) % 24;
  const min = Math.floor((h - Math.floor(h)) * 60);
  return `${String(hr).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export default function AudioSettingsModal({
  catalog,
  masterVolume,
  muted,
  timeOfDay,
  autoTimeCycle,
  onVolumeChange,
  onToggleMute,
  onTimeOfDayChange,
  onToggleAutoTime,
  onClose,
}: AudioSettingsModalProps) {
  const [customSlots, setCustomSlots] = useState<CustomAudioSlot[]>(() =>
    RealAudioEngine.getCustomSamples(),
  );
  const [selectedSlotKey, setSelectedSlotKey] = useState(GENERAL_AUDIO_SLOTS[0].key);
  const [speciesTargetId, setSpeciesTargetId] = useState(catalog[0]?.id || 'chasmosaurus_belli');
  const [speciesAction, setSpeciesAction] = useState<'roar' | 'idle'>('roar');
  const [uploadMode, setUploadMode] = useState<'general' | 'species'>('general');

  const handleUploadAudio = async (file: File) => {
    const key =
      uploadMode === 'general'
        ? selectedSlotKey
        : `species:${speciesTargetId}:${speciesAction}`;

    const label =
      uploadMode === 'general'
        ? GENERAL_AUDIO_SLOTS.find((s) => s.key === selectedSlotKey)?.label || key
        : `${
            catalog.find((c) => c.id === speciesTargetId)?.speciesName || speciesTargetId
          } (${speciesAction})`;

    await RealAudioEngine.registerCustomSample(key, label, file);
    setCustomSlots(RealAudioEngine.getCustomSamples());
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4 sm:p-6">
      <div className="w-full max-w-[780px] max-h-[86vh] bg-[#14110e] border border-white/12 rounded-xl flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#f5f0e6]">
              Atmosphere & Sample Audio Pack Manager
            </h2>
            <p className="text-xs text-[#a89f91] mt-0.5">
              Pure sample-based 3D bio-acoustic engine with body-mass pitch scaling — drop custom .mp3, .wav, or .ogg recordings
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#a89f91] hover:text-[#f5f0e6] hover:bg-white/10 transition-colors"
            aria-label="Close Settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Atmosphere / Time of Day */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#dcd4c6] flex items-center gap-1.5">
                <Sun className="w-4 h-4 text-[#eab354]" />
                <span>Badlands Solar Cycle</span>
              </h3>
              <button
                type="button"
                onClick={onToggleAutoTime}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  autoTimeCycle
                    ? 'bg-[#d9822b] text-[#0f0d0b]'
                    : 'bg-white/10 text-[#a89f91]'
                }`}
              >
                {autoTimeCycle ? 'Auto-Cycle On' : 'Manual Sun Lock'}
              </button>
            </div>

            <div className="flex items-center gap-4">
              <input
                type="range"
                min={5.5}
                max={20.5}
                step={0.1}
                value={timeOfDay}
                onChange={(e) => onTimeOfDayChange(parseFloat(e.target.value))}
                className="flex-1 accent-[#eab354]"
              />
              <span className="font-mono-tabular text-xs text-[#f5f0e6] w-12 text-right">
                {formatHour(timeOfDay)}
              </span>
            </div>
          </section>

          {/* Master Audio Volume */}
          <section className="space-y-3 pt-4 border-t border-white/10">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#dcd4c6]">
                Master Audio Output
              </h3>
              <button
                type="button"
                onClick={onToggleMute}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/10 hover:bg-white/15 text-xs text-[#f5f0e6]"
              >
                {muted ? (
                  <>
                    <VolumeX className="w-3.5 h-3.5 text-[#a89f91]" />
                    <span>Muted</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-[#eab354]" />
                    <span>Active</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center gap-4">
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={masterVolume}
                onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                className="flex-1 accent-[#d9822b]"
              />
              <span className="font-mono-tabular text-xs text-[#f5f0e6] w-12 text-right">
                {Math.round(masterVolume * 100)}%
              </span>
            </div>
          </section>

          {/* Custom Bio-Acoustic Sample Pack Manager */}
          <section className="space-y-4 pt-4 border-t border-white/10">
            <div>
              <h3 className="text-xs font-semibold text-[#dcd4c6]">
                Custom Audio Pack Manager (.mp3 / .wav / .ogg)
              </h3>
              <p className="text-[11px] text-[#a89f91] mt-0.5">
                Assign your own real-world animal calls, dinosaur roars, gravel footsteps, or canyon wind recordings. Playback pitch scales automatically by creature body mass (0.6×–1.3×).
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setUploadMode('general')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                  uploadMode === 'general'
                    ? 'bg-[#d9822b] text-[#0f0d0b]'
                    : 'bg-white/5 text-[#a89f91]'
                }`}
              >
                Biome / Clade Slot
              </button>
              <button
                type="button"
                onClick={() => setUploadMode('species')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                  uploadMode === 'species'
                    ? 'bg-[#d9822b] text-[#0f0d0b]'
                    : 'bg-white/5 text-[#a89f91]'
                }`}
              >
                Specific Species Override
              </button>
            </div>

            {uploadMode === 'general' ? (
              <select
                value={selectedSlotKey}
                onChange={(e) => setSelectedSlotKey(e.target.value)}
                className="w-full bg-[#1d1915] border border-white/10 rounded-md px-3 py-2 text-xs text-[#f5f0e6] focus:outline-none focus:border-[#d9822b]"
              >
                {GENERAL_AUDIO_SLOTS.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={speciesTargetId}
                  onChange={(e) => setSpeciesTargetId(e.target.value)}
                  className="sm:col-span-2 bg-[#1d1915] border border-white/10 rounded-md px-3 py-2 text-xs text-[#f5f0e6]"
                >
                  {catalog.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.speciesName}
                    </option>
                  ))}
                </select>
                <select
                  value={speciesAction}
                  onChange={(e) => setSpeciesAction(e.target.value as 'roar' | 'idle')}
                  className="bg-[#1d1915] border border-white/10 rounded-md px-3 py-2 text-xs text-[#f5f0e6]"
                >
                  <option value="roar">Vocalize / Roar</option>
                  <option value="idle">Idle Call</option>
                </select>
              </div>
            )}

            <label className="flex items-center justify-center gap-2 p-4 border border-dashed border-white/20 hover:border-[#d9822b] rounded-lg bg-[#1b1713] cursor-pointer text-xs text-[#dcd4c6] transition-colors">
              <Upload className="w-4 h-4 text-[#eab354]" />
              <span>Select .mp3, .wav, or .ogg audio sample for this slot</span>
              <input
                type="file"
                accept=".mp3,.wav,.ogg,audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUploadAudio(file);
                }}
              />
            </label>

            {customSlots.length > 0 && (
              <div className="divide-y divide-white/[0.06] border border-white/10 rounded-lg overflow-hidden">
                {customSlots.map((slot) => (
                  <div
                    key={slot.key}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#191512] text-xs"
                  >
                    <div className="min-w-0">
                      <div className="text-[#f5f0e6] font-medium truncate">
                        {slot.label}
                      </div>
                      <div className="text-[11px] text-[#a89f91] truncate">
                        {slot.fileName}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => RealAudioEngine.playSfx(slot.key)}
                        className="p-1.5 rounded bg-white/10 hover:bg-white/15 text-[#eab354]"
                        title="Preview audio sample"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          RealAudioEngine.removeCustomSample(slot.key);
                          setCustomSlots(RealAudioEngine.getCustomSamples());
                        }}
                        className="p-1.5 rounded bg-white/5 hover:bg-red-900/40 text-[#a89f91] hover:text-red-200"
                        title="Remove custom sample"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
