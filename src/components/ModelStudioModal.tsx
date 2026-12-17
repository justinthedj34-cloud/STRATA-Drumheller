import { useMemo, useState } from 'react';
import { Box, FileJson, Layers, Sparkles, Upload, X } from 'lucide-react';
import type { EraId, HabitatType, SpeciesEntry } from '../types/paleo';
import { parseBbmodelJson } from '../engine/bbmodelLoader';
import { CreaturePreview3D } from './CreaturePreview3D';

interface ModelStudioModalProps {
  activeEra: EraId;
  onClose: () => void;
  onImportAndSpawn: (species: SpeciesEntry) => void;
}

// Built-in valid Blockbench .bbmodel JSON sample (Drumheller Chasmosaur Hatchling)
// so users can immediately test real .bbmodel hierarchy/UV/PBR importing with 1 click!
const SAMPLE_DRUMHELLER_BBMODEL = JSON.stringify(
  {
    name: 'Chasmosaurus_Hatchling_Drumheller',
    resolution: { width: 32, height: 32 },
    elements: [
      {
        uuid: 'body_cube',
        name: 'torso',
        from: [-4, 5, -6],
        to: [4, 11, 5],
        origin: [0, 8, 0],
      },
      {
        uuid: 'head_cube',
        name: 'head',
        from: [-3, 7, 5],
        to: [3, 12, 11],
        origin: [0, 9, 5],
      },
      {
        uuid: 'beak_cube',
        name: 'beak',
        from: [-2, 7, 11],
        to: [2, 10, 14],
        origin: [0, 8, 11],
      },
      {
        uuid: 'frill_cube',
        name: 'heart_frill',
        from: [-6, 10, 3],
        to: [6, 19, 5],
        origin: [0, 11, 4],
        rotation: [-22, 0, 0],
      },
      {
        uuid: 'tail_cube',
        name: 'tail_01',
        from: [-2, 6, -13],
        to: [2, 9, -6],
        origin: [0, 7, -6],
      },
      {
        uuid: 'leg_fl',
        name: 'leg_fl',
        from: [-5, 0, 1],
        to: [-2, 6, 4],
        origin: [-3.5, 6, 2.5],
      },
      {
        uuid: 'leg_fr',
        name: 'leg_fr',
        from: [2, 0, 1],
        to: [5, 6, 4],
        origin: [3.5, 6, 2.5],
      },
      {
        uuid: 'leg_bl',
        name: 'leg_bl',
        from: [-5, 0, -5],
        to: [-2, 6, -2],
        origin: [-3.5, 6, -3.5],
      },
      {
        uuid: 'leg_br',
        name: 'leg_br',
        from: [2, 0, -5],
        to: [5, 6, -2],
        origin: [3.5, 6, -3.5],
      },
    ],
    outliner: [
      {
        name: 'pelvis',
        origin: [0, 8, 0],
        children: [
          'body_cube',
          {
            name: 'head',
            origin: [0, 9, 5],
            children: ['head_cube', 'beak_cube', 'frill_cube'],
          },
          {
            name: 'tail_01',
            origin: [0, 7, -6],
            children: ['tail_cube'],
          },
          'leg_fl',
          'leg_fr',
          'leg_bl',
          'leg_br',
        ],
      },
    ],
    textures: [],
  },
  null,
  2,
);

export default function ModelStudioModal({
  activeEra,
  onClose,
  onImportAndSpawn,
}: ModelStudioModalProps) {
  const [bbJson, setBbJson] = useState<string | null>(null);
  const [modelTitle, setModelTitle] = useState('Custom Specimen');
  const [lengthMeters, setLengthMeters] = useState(3.2);
  const [habitat, setHabitat] = useState<HabitatType>('terrestrial');
  const [error, setError] = useState<string | null>(null);

  const parsedInfo = useMemo(() => {
    if (!bbJson) return null;
    try {
      const res = parseBbmodelJson(bbJson, lengthMeters);
      // Immediately dispose probe geometries/materials since CreaturePreview3D builds its own
      res.materials.forEach((m) => m.dispose());
      res.textures.forEach((t) => t.dispose());
      return {
        modelName: res.modelName,
        boneNames: res.boneNames,
        cubeCount: res.cubeCount,
        textureCount: res.textureCount,
      };
    } catch {
      return null;
    }
  }, [bbJson, lengthMeters]);

  const previewSpecies: SpeciesEntry | null = useMemo(() => {
    if (!bbJson || !parsedInfo) return null;
    return {
      id: `bb_${modelTitle.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${bbJson.length}`,
      genus: modelTitle.split(' ')[0] || 'Specimen',
      speciesName: modelTitle,
      commonName: 'Imported Blockbench .bbmodel',
      clade: 'Custom Blockbench PBR Rig',
      rigTemplate: habitat === 'aquatic' ? 'marine_reptile' : habitat === 'aerial' ? 'pterosaur' : 'ceratopsian',
      era: activeEra,
      periodLabel: 'Custom Import',
      formation: 'Model Studio .bbmodel',
      ageMa: 'Custom',
      habitat,
      diet: 'herbivore',
      lengthMeters,
      weightKg: Math.round(Math.pow(lengthMeters, 3) * 16),
      speedMps: 6.8,
      temperament: 'docile',
      palette: {
        primary: '#8f6b4a',
        secondary: '#3d2c1e',
        belly: '#cfc0a5',
        accent: '#d9822b',
        beakOrHorn: '#e3d5b8',
        eye: '#eab354',
        pattern: 'mottled',
      },
      features: {},
      paleobiologyNotes: `Imported custom Blockbench .bbmodel (${parsedInfo.cubeCount} articulated cubes, ${parsedInfo.boneNames.length} outliner bones) with automatic PBR bump and roughness shading.`,
      fossilDiscoverySite: 'Local Model Studio Import',
      isCustomBbmodel: true,
      bbmodelJson: bbJson,
    };
  }, [bbJson, parsedInfo, modelTitle, lengthMeters, habitat, activeEra]);

  const handleFile = async (file: File) => {
    setError(null);
    try {
      const text = await file.text();
      const res = parseBbmodelJson(text, lengthMeters);
      res.materials.forEach((m) => m.dispose());
      res.textures.forEach((t) => t.dispose());
      setBbJson(text);
      setModelTitle(res.modelName || file.name.replace(/\.bbmodel$/i, ''));
    } catch {
      setError('Could not parse file. Please select a valid Blockbench .bbmodel JSON file.');
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4 sm:p-6">
      <div className="w-full max-w-[1040px] max-h-[86vh] bg-[#14110e] border border-white/12 rounded-xl flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#f5f0e6]">
              Blockbench Model Studio
            </h2>
            <p className="text-xs text-[#a89f91] mt-0.5">
              Import real .bbmodel files preserving outliner bone hierarchy, pivots, UVs, and auto-generated PBR maps
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#a89f91] hover:text-[#f5f0e6] hover:bg-white/10 transition-colors"
            aria-label="Close Model Studio"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto">
          {/* Left Panel: Upload, Settings & Bone Hierarchy */}
          <div className="lg:col-span-5 p-5 border-b lg:border-b-0 lg:border-r border-white/10 space-y-5">
            {/* Drop Zone */}
            <label className="flex flex-col items-center justify-center gap-2 p-6 border border-dashed border-white/20 hover:border-[#d9822b]/70 rounded-lg bg-[#1b1713] cursor-pointer transition-colors text-center">
              <Upload className="w-6 h-6 text-[#eab354]" />
              <div className="text-xs font-medium text-[#f5f0e6]">
                Drop a Blockbench .bbmodel file or click to browse
              </div>
              <div className="text-[11px] text-[#a89f91]">
                Supports embedded PNG textures, bone pivots, and per-face UVs
              </div>
              <input
                type="file"
                accept=".bbmodel,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFile(file);
                }}
              />
            </label>

            <button
              type="button"
              onClick={() => {
                setError(null);
                setBbJson(SAMPLE_DRUMHELLER_BBMODEL);
                setModelTitle('Chasmosaurus Hatchling');
                setLengthMeters(1.8);
                setHabitat('terrestrial');
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 text-[#dcd4c6] transition-colors"
            >
              <FileJson className="w-4 h-4 text-[#eab354]" />
              <span>Load Sample Drumheller Hatchling .bbmodel</span>
            </button>

            {error && (
              <div className="p-3 rounded-lg bg-red-950/50 border border-red-500/30 text-xs text-red-200">
                {error}
              </div>
            )}

            {/* Specimen Configuration */}
            <div className="space-y-3 pt-2 border-t border-white/10">
              <div>
                <label className="block text-xs text-[#a89f91] mb-1">
                  Specimen Name
                </label>
                <input
                  type="text"
                  value={modelTitle}
                  onChange={(e) => setModelTitle(e.target.value)}
                  className="w-full bg-[#1d1915] border border-white/10 rounded-md px-3 py-1.5 text-xs text-[#f5f0e6] focus:outline-none focus:border-[#d9822b]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-[#a89f91]">World Scale (Length)</span>
                  <span className="font-mono-tabular text-[#f5f0e6]">
                    {lengthMeters.toFixed(1)} m
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={18}
                  step={0.1}
                  value={lengthMeters}
                  onChange={(e) => setLengthMeters(parseFloat(e.target.value))}
                  className="w-full accent-[#d9822b]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#a89f91] mb-1.5">
                  Spawn Habitat Rule
                </label>
                <div className="flex gap-1.5">
                  {(['terrestrial', 'aquatic', 'aerial'] as const).map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setHabitat(h)}
                      className={`flex-1 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                        habitat === h
                          ? 'bg-[#d9822b] text-[#0f0d0b]'
                          : 'bg-white/5 text-[#a89f91] hover:text-[#f5f0e6]'
                      }`}
                    >
                      {h}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Outliner Bone Hierarchy Readout */}
            {parsedInfo && (
              <div className="pt-3 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#dcd4c6] font-medium flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#eab354]" />
                    <span>Outliner Skeleton</span>
                  </span>
                  <span className="font-mono-tabular text-[#a89f91]">
                    {parsedInfo.cubeCount} cubes · {parsedInfo.textureCount} textures
                  </span>
                </div>
                <div className="max-h-28 overflow-y-auto bg-[#1b1713] rounded-md p-2.5 text-[11px] font-mono-tabular text-[#a89f91] space-y-0.5">
                  {parsedInfo.boneNames.length > 0 ? (
                    parsedInfo.boneNames.map((bn, idx) => (
                      <div key={`${bn}_${idx}`}>· {bn}</div>
                    ))
                  ) : (
                    <div>· root (ungrouped cubes)</div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right Panel: Live 3D PBR Preview & Spawn */}
          <div className="lg:col-span-7 p-5 flex flex-col gap-4">
            <div className="flex-1 min-h-[340px] border border-white/10 rounded-lg overflow-hidden bg-[#120f0d] flex items-center justify-center">
              {previewSpecies ? (
                <CreaturePreview3D
                  species={previewSpecies}
                  animState="idle_breathe"
                  showHumanScale={true}
                />
              ) : (
                <div className="text-center p-8 space-y-2 max-w-sm">
                  <Box className="w-8 h-8 text-[#a89f91] mx-auto stroke-[1.5]" />
                  <div className="text-sm font-medium text-[#f5f0e6]">
                    No .bbmodel loaded yet
                  </div>
                  <p className="text-xs text-[#a89f91]">
                    Drop your own Blockbench model on the left or load the sample
                    Drumheller Hatchling to inspect its skeletal rig and spawn it live.
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-[#a89f91]">
                PBR roughness & scale bump maps are synthesized automatically on import.
              </span>
              <button
                type="button"
                disabled={!previewSpecies}
                onClick={() => {
                  if (!previewSpecies) return;
                  onImportAndSpawn(previewSpecies);
                  onClose();
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#d9822b] hover:bg-[#e58f38] text-[#0f0d0b] transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Add & Spawn Near Explorer</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
