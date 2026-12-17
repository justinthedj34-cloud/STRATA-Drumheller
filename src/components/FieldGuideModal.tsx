import { useMemo, useState } from 'react';
import {
  Check,
  Database,
  Globe,
  Loader2,
  MapPin,
  Ruler,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  CreatureAnimState,
  EraId,
  HabitatType,
  SpeciesEntry,
} from '../types/paleo';
import { ERAS, ERA_LIST } from '../data/drumhellerSpecies';
import { AssetCache } from '../engine/AssetCache';
import { searchPbdbAndWikipedia } from '../services/paleoApi';
import { CreaturePreview3D } from './CreaturePreview3D';

interface FieldGuideModalProps {
  catalog: SpeciesEntry[];
  scannedIds: string[];
  activeEra: EraId;
  onClose: () => void;
  onSpawnNearPlayer: (species: SpeciesEntry) => void;
  onAddPbdbSpecies: (species: SpeciesEntry) => void;
}

const ANIM_OPTIONS: Array<{ id: CreatureAnimState; label: string }> = [
  { id: 'idle_breathe', label: 'Idle' },
  { id: 'walk', label: 'Walk / Swim' },
  { id: 'threat_display', label: 'Threat Display' },
  { id: 'vocalize_roar', label: 'Roar' },
  { id: 'graze_drink', label: 'Graze' },
  { id: 'sleep_rest', label: 'Rest' },
];

export default function FieldGuideModal({
  catalog,
  scannedIds,
  onClose,
  onSpawnNearPlayer,
  onAddPbdbSpecies,
}: FieldGuideModalProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [eraFilter, setEraFilter] = useState<EraId | 'all'>('all');
  const [habitatFilter, setHabitatFilter] = useState<HabitatType | 'all'>('all');
  const [selectedId, setSelectedId] = useState<string>(
    catalog[0]?.id || 'chasmosaurus_belli',
  );
  const [animState, setAnimState] = useState<CreatureAnimState>('idle_breathe');
  const [showHumanScale, setShowHumanScale] = useState(true);
  const [showPbrLayers, setShowPbrLayers] = useState(false);

  // Live PBDB + Wikipedia discovery state
  const [pbdbQuery, setPbdbQuery] = useState('');
  const [pbdbLoading, setPbdbLoading] = useState(false);
  const [pbdbError, setPbdbError] = useState<string | null>(null);
  const [pbdbResults, setPbdbResults] = useState<SpeciesEntry[]>([]);

  const scannedSet = useMemo(() => new Set(scannedIds), [scannedIds]);

  const filteredSpecies = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return catalog.filter((sp) => {
      if (eraFilter !== 'all' && sp.era !== eraFilter) return false;
      if (habitatFilter !== 'all' && sp.habitat !== habitatFilter) return false;
      if (!q) return true;
      return (
        sp.genus.toLowerCase().includes(q) ||
        sp.speciesName.toLowerCase().includes(q) ||
        sp.commonName.toLowerCase().includes(q) ||
        sp.clade.toLowerCase().includes(q) ||
        sp.rigTemplate.toLowerCase().includes(q)
      );
    });
  }, [catalog, searchTerm, eraFilter, habitatFilter]);

  const selectedSpecies = useMemo(() => {
    return (
      catalog.find((s) => s.id === selectedId) ||
      pbdbResults.find((s) => s.id === selectedId) ||
      filteredSpecies[0] ||
      catalog[0]
    );
  }, [catalog, pbdbResults, filteredSpecies, selectedId]);

  const pbrPreviewDataUrls = useMemo(() => {
    if (!showPbrLayers || !selectedSpecies || selectedSpecies.isCustomBbmodel) {
      return null;
    }
    const bundle = AssetCache.getSpeciesMaterials(selectedSpecies);
    return {
      albedo: bundle.albedoCanvas.toDataURL(),
      bump: bundle.bumpCanvas.toDataURL(),
      roughness: bundle.roughnessCanvas.toDataURL(),
    };
  }, [showPbrLayers, selectedSpecies]);

  const handlePbdbSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pbdbQuery.trim().length < 2) return;
    setPbdbLoading(true);
    setPbdbError(null);
    try {
      const found = await searchPbdbAndWikipedia(pbdbQuery);
      setPbdbResults(found);
      if (found.length === 0) {
        setPbdbError(`No PBDB taxa matched "${pbdbQuery}". Try a genus like Carnotaurus, Ammonites, or Opabinia.`);
      } else {
        setSelectedId(found[0].id);
      }
    } catch {
      setPbdbError('PBDB network query unavailable. Browse the 48 built-in Drumheller & Deep Time genera.');
    } finally {
      setPbdbLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4 sm:p-6">
      <div className="w-full max-w-[1260px] h-[88vh] bg-[#14110e] border border-white/12 rounded-xl flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#f5f0e6]">
              Paleo Field Guide
            </h2>
            <p className="text-xs text-[#a89f91] mt-0.5 font-mono-tabular">
              {scannedIds.length} of {catalog.length} genera logged · Procedural Blockbench PBR Inspector
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#a89f91] hover:text-[#f5f0e6] hover:bg-white/10 transition-colors"
            aria-label="Close Field Guide"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main Split Layout */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
          {/* Left Column: Filters + Search + PBDB Discovery + Species List */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-white/10 flex flex-col min-h-0">
            <div className="p-4 space-y-3 border-b border-white/10">
              {/* Built-in Catalog Search */}
              <div className="relative">
                <Search className="w-4 h-4 text-[#a89f91] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Filter 48+ genera, clades, or rigs..."
                  className="w-full bg-[#1d1915] border border-white/10 rounded-lg pl-9 pr-3 py-2 text-xs text-[#f5f0e6] placeholder:text-[#787066] focus:outline-none focus:border-[#d9822b]"
                />
              </div>

              {/* Era Filter Buttons */}
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setEraFilter('all')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    eraFilter === 'all'
                      ? 'bg-[#d9822b] text-[#0f0d0b]'
                      : 'bg-white/5 text-[#a89f91] hover:text-[#f5f0e6]'
                  }`}
                >
                  All Strata
                </button>
                {ERA_LIST.map((er) => (
                  <button
                    key={er.id}
                    type="button"
                    onClick={() => setEraFilter(er.id)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                      eraFilter === er.id
                        ? 'bg-[#d9822b] text-[#0f0d0b]'
                        : 'bg-white/5 text-[#a89f91] hover:text-[#f5f0e6]'
                    }`}
                  >
                    {er.id === 'drumheller_park'
                      ? 'Drumheller'
                      : er.id === 'horseshoe_canyon'
                        ? 'Horseshoe'
                        : er.id === 'morrison_jurassic'
                          ? 'Jurassic'
                          : 'Bearpaw Sea'}
                  </button>
                ))}
              </div>

              {/* Habitat Filter Buttons */}
              <div className="flex items-center gap-1">
                {(['all', 'terrestrial', 'aquatic', 'aerial'] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHabitatFilter(h)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                      habitatFilter === h
                        ? 'bg-white/15 text-[#f5f0e6]'
                        : 'bg-white/[0.03] text-[#a89f91] hover:text-[#f5f0e6]'
                    }`}
                  >
                    {h === 'all' ? 'All Habitats' : h}
                  </button>
                ))}
              </div>

              {/* Live PBDB + Wikipedia Taxon Lookup */}
              <form onSubmit={handlePbdbSearch} className="pt-2 border-t border-white/10">
                <label className="text-[11px] text-[#a89f91] flex items-center gap-1.5 mb-1.5">
                  <Globe className="w-3.5 h-3.5 text-[#38a3b8]" />
                  <span>PBDB + Wikipedia Global Taxon Discovery</span>
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={pbdbQuery}
                    onChange={(e) => setPbdbQuery(e.target.value)}
                    placeholder="e.g. Baryonyx, Hallucigenia, Stethacanthus"
                    className="flex-1 bg-[#1d1915] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-[#f5f0e6] placeholder:text-[#787066] focus:outline-none focus:border-[#38a3b8]"
                  />
                  <button
                    type="submit"
                    disabled={pbdbLoading}
                    className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#214f5c] hover:bg-[#2a6575] text-[#f5f0e6] transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    {pbdbLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      'Query PBDB'
                    )}
                  </button>
                </div>
                {pbdbError && (
                  <p className="mt-1.5 text-[11px] text-[#e0985c]">{pbdbError}</p>
                )}
              </form>
            </div>

            {/* Scrollable Species Directory */}
            <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
              {pbdbResults.length > 0 && (
                <div className="bg-[#162126]/60">
                  <div className="px-4 py-1.5 text-[11px] text-[#7cc8d6] font-medium flex items-center justify-between">
                    <span>PBDB Live Results ({pbdbResults.length})</span>
                    <button
                      type="button"
                      onClick={() => setPbdbResults([])}
                      className="text-[#a89f91] hover:text-[#f5f0e6]"
                    >
                      Clear
                    </button>
                  </div>
                  {pbdbResults.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => setSelectedId(sp.id)}
                      className={`w-full text-left px-4 py-2.5 transition-colors ${
                        selectedSpecies?.id === sp.id
                          ? 'bg-[#214f5c]/40'
                          : 'hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-[#f5f0e6] truncate">
                          {sp.speciesName}
                        </span>
                        <span className="text-[11px] font-mono-tabular text-[#7cc8d6] shrink-0">
                          {sp.lengthMeters}m
                        </span>
                      </div>
                      <div className="text-[11px] text-[#a89f91] truncate">
                        {sp.clade} · {sp.rigTemplate.replace('_', ' ')} · {sp.habitat}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {filteredSpecies.map((sp) => {
                const isScanned = scannedSet.has(sp.id);
                const isSelected = selectedSpecies?.id === sp.id;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => setSelectedId(sp.id)}
                    className={`w-full text-left px-4 py-2.5 transition-colors ${
                      isSelected ? 'bg-[#d9822b]/18' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-[#f5f0e6] truncate">
                        {sp.genus}
                      </span>
                      <span className="text-[11px] font-mono-tabular text-[#a89f91] shrink-0 flex items-center gap-1.5">
                        {isScanned && (
                          <Check className="w-3.5 h-3.5 text-[#63a375]" />
                        )}
                        {sp.lengthMeters}m
                      </span>
                    </div>
                    <div className="text-[11px] text-[#a89f91] truncate mt-0.5">
                      {sp.commonName} · {sp.clade}
                    </div>
                  </button>
                );
              })}

              {filteredSpecies.length === 0 && (
                <div className="p-6 text-center text-xs text-[#a89f91]">
                  No built-in species match that filter. Try querying PBDB above.
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Live 3D PBR Inspector + Taxonomy & Spawn Action */}
          {selectedSpecies && (
            <div className="lg:col-span-8 flex flex-col min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5">
              {/* Top Specimen Identity + Primary Spawn Action */}
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h3 className="font-display text-2xl font-semibold text-[#f5f0e6]">
                    {selectedSpecies.speciesName}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#a89f91]">
                    <span className="text-[#dcd4c6]">{selectedSpecies.commonName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedSpecies.clade}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">
                      {selectedSpecies.rigTemplate.replace('_', ' ')} rig
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{selectedSpecies.ageMa}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {selectedSpecies.isPbdbDiscovered &&
                    !catalog.some((c) => c.id === selectedSpecies.id) && (
                      <button
                        type="button"
                        onClick={() => onAddPbdbSpecies(selectedSpecies)}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-[#f5f0e6] transition-colors whitespace-nowrap"
                      >
                        <Database className="w-3.5 h-3.5 text-[#38a3b8]" />
                        <span>Save to Field Guide</span>
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() => {
                      if (
                        selectedSpecies.isPbdbDiscovered &&
                        !catalog.some((c) => c.id === selectedSpecies.id)
                      ) {
                        onAddPbdbSpecies(selectedSpecies);
                      }
                      onSpawnNearPlayer(selectedSpecies);
                      onClose();
                    }}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#d9822b] hover:bg-[#e58f38] text-[#0f0d0b] transition-colors whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Spawn Near Explorer</span>
                  </button>
                </div>
              </div>

              {/* Interactive 3D PBR Turntable Viewport */}
              <div className="relative w-full h-[310px] sm:h-[340px] border border-white/10 rounded-lg overflow-hidden">
                <CreaturePreview3D
                  species={selectedSpecies}
                  animState={animState}
                  showHumanScale={showHumanScale}
                />

                {/* Viewport Overlay Controls (Bottom Bar inside 3D stage) */}
                <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
                  <div className="pointer-events-auto flex flex-wrap items-center gap-1 bg-[#0f0d0b]/85 border border-white/10 rounded-md p-1">
                    {ANIM_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAnimState(opt.id)}
                        className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                          animState === opt.id
                            ? 'bg-[#d9822b] text-[#0f0d0b]'
                            : 'text-[#a89f91] hover:text-[#f5f0e6]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="pointer-events-auto flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowHumanScale((v) => !v)}
                      className={`flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                        showHumanScale
                          ? 'bg-[#1f1a15] border-[#eab354]/60 text-[#f5f0e6]'
                          : 'bg-[#0f0d0b]/85 border-white/10 text-[#a89f91]'
                      }`}
                    >
                      <Ruler className="w-3 h-3 text-[#eab354]" />
                      <span>1.75m Scale</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPbrLayers((v) => !v)}
                      className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                        showPbrLayers
                          ? 'bg-[#1f1a15] border-[#38a3b8]/60 text-[#f5f0e6]'
                          : 'bg-[#0f0d0b]/85 border-white/10 text-[#a89f91]'
                      }`}
                    >
                      PBR Maps
                    </button>
                  </div>
                </div>
              </div>

              {/* Optional PBR Texture Layer Inspector */}
              {showPbrLayers && pbrPreviewDataUrls && (
                <div className="grid grid-cols-3 gap-3 border-t border-white/10 pt-4">
                  {(
                    [
                      ['Albedo Markings', pbrPreviewDataUrls.albedo],
                      ['Scale / Feather Bump', pbrPreviewDataUrls.bump],
                      ['Roughness Map', pbrPreviewDataUrls.roughness],
                    ] as const
                  ).map(([title, src]) => (
                    <div key={title} className="space-y-1.5">
                      <div className="text-[11px] text-[#a89f91]">{title}</div>
                      <img
                        src={src}
                        alt={title}
                        className="w-full h-20 object-cover rounded border border-white/10 [image-rendering:pixelated]"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Clean Unboxed Key Metrics Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 border-y border-white/10 text-xs">
                <div>
                  <div className="text-[#a89f91]">Length</div>
                  <div className="mt-0.5 text-sm font-semibold font-mono-tabular text-[#f5f0e6]">
                    {selectedSpecies.lengthMeters} m
                  </div>
                </div>
                <div>
                  <div className="text-[#a89f91]">Estimated Mass</div>
                  <div className="mt-0.5 text-sm font-semibold font-mono-tabular text-[#f5f0e6]">
                    {selectedSpecies.weightKg.toLocaleString()} kg
                  </div>
                </div>
                <div>
                  <div className="text-[#a89f91]">Habitat & Diet</div>
                  <div className="mt-0.5 text-sm font-medium capitalize text-[#f5f0e6]">
                    {selectedSpecies.habitat} · {selectedSpecies.diet.replace('_', ' ')}
                  </div>
                </div>
                <div>
                  <div className="text-[#a89f91]">Stratum</div>
                  <div className="mt-0.5 text-sm font-medium text-[#f5f0e6] truncate">
                    {ERAS[selectedSpecies.era].name}
                  </div>
                </div>
              </div>

              {/* Paleobiology Notes & Fossil Site */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-[#dcd4c6]">
                  Paleobiology & Anatomy Notes
                </h4>
                <p className="text-sm leading-relaxed text-[#bfb7aa]">
                  {selectedSpecies.paleobiologyNotes}
                </p>
                <div className="pt-1 flex items-center gap-1.5 text-xs text-[#a89f91]">
                  <MapPin className="w-3.5 h-3.5 text-[#d9822b] shrink-0" />
                  <span>
                    {selectedSpecies.formation} — {selectedSpecies.fossilDiscoverySite}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
