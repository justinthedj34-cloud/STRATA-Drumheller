import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Database,
  Download,
  ExternalLink,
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
import {
  WIKI_PREHISTORIC_CATEGORIES,
  fetchWikipediaPrehistoricList,
  type WikiExtractedTaxon,
  type WikiListExtractionResult,
} from '../data/wikipediaPrehistoricLists';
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
  const [sidebarMode, setSidebarMode] = useState<'catalog' | 'wiki_lists'>('catalog');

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

  // Wikipedia Prehistoric Lists importer state
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(
    WIKI_PREHISTORIC_CATEGORIES[0].id,
  );
  const [selectedWikiList, setSelectedWikiList] = useState<string>(
    WIKI_PREHISTORIC_CATEGORIES[0].lists[0],
  );
  const [customWikiListInput, setCustomWikiListInput] = useState('');
  const [wikiListFilter, setWikiListFilter] = useState('');
  const [wikiListLoading, setWikiListLoading] = useState(false);
  const [wikiListError, setWikiListError] = useState<string | null>(null);
  const [wikiListData, setWikiListData] = useState<WikiListExtractionResult | null>(null);
  const [importingTaxon, setImportingTaxon] = useState<string | null>(null);
  const [batchStatus, setBatchStatus] = useState<{
    running: boolean;
    done: number;
    total: number;
  } | null>(null);

  const wikiAbortRef = useRef<AbortController | null>(null);
  const batchCancelRef = useRef(false);

  // Close on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const scannedSet = useMemo(() => new Set(scannedIds), [scannedIds]);
  const catalogIdSet = useMemo(() => new Set(catalog.map((c) => c.id)), [catalog]);
  const catalogNameSet = useMemo(() => {
    const set = new Set<string>();
    for (const c of catalog) {
      set.add(c.genus.toLowerCase());
      set.add(c.speciesName.toLowerCase());
    }
    return set;
  }, [catalog]);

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

  const unsavedPbdbResults = useMemo(
    () => pbdbResults.filter((sp) => !catalogIdSet.has(sp.id)),
    [pbdbResults, catalogIdSet],
  );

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

  const activeCategory = useMemo(
    () =>
      WIKI_PREHISTORIC_CATEGORIES.find((c) => c.id === selectedCategoryId) ||
      WIKI_PREHISTORIC_CATEGORIES[0],
    [selectedCategoryId],
  );

  const filteredWikiTaxa = useMemo(() => {
    if (!wikiListData) return [];
    const q = wikiListFilter.trim().toLowerCase();
    if (!q) return wikiListData.taxa;
    return wikiListData.taxa.filter(
      (t) =>
        t.queryName.toLowerCase().includes(q) ||
        t.displayName.toLowerCase().includes(q),
    );
  }, [wikiListData, wikiListFilter]);

  // Load selected Wikipedia list automatically when switching into wiki_lists mode or picking a list
  const loadWikiList = async (title: string) => {
    const clean = title.trim();
    if (!clean) return;
    wikiAbortRef.current?.abort();
    const controller = new AbortController();
    wikiAbortRef.current = controller;

    setSelectedWikiList(clean);
    setWikiListLoading(true);
    setWikiListError(null);
    try {
      const result = await fetchWikipediaPrehistoricList(clean, controller.signal);
      setWikiListData(result);
      if (result.taxa.length === 0 && result.subLists.length === 0) {
        setWikiListError(`No taxa links found on "${clean}".`);
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setWikiListError(`Could not load "${clean}" from Wikipedia.`);
      }
    } finally {
      setWikiListLoading(false);
    }
  };

  useEffect(() => {
    if (sidebarMode === 'wiki_lists' && !wikiListData && !wikiListLoading) {
      void loadWikiList(selectedWikiList);
    }
  }, [sidebarMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const lookupTaxonInPbdb = async (query: string): Promise<SpeciesEntry[]> => {
    const trimmed = query.trim();
    let found = await searchPbdbAndWikipedia(trimmed);
    // If a full binomial (e.g. "Smilodon fatalis") misses, fall back to genus ("Smilodon")
    if (found.length === 0 && trimmed.includes(' ')) {
      const genusOnly = trimmed.split(/\s+/)[0];
      if (genusOnly.length >= 3) {
        found = await searchPbdbAndWikipedia(genusOnly);
      }
    }
    return found;
  };

  const handlePbdbSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = pbdbQuery.trim();
    if (q.length < 2) return;
    setPbdbLoading(true);
    setPbdbError(null);
    try {
      const found = await lookupTaxonInPbdb(q);
      setPbdbResults(found);
      if (found.length === 0) {
        setPbdbError(
          `No PBDB taxa matched "${q}". Try a genus like Carnotaurus, Ammonites, or Opabinia.`,
        );
      } else {
        setSelectedId(found[0].id);
      }
    } catch {
      setPbdbError(
        `PBDB network query unavailable. Browse the ${catalog.length} built-in genera.`,
      );
    } finally {
      setPbdbLoading(false);
    }
  };

  const handleImportWikiTaxon = async (taxon: WikiExtractedTaxon) => {
    // If already in catalog, select it right away without an extra network call
    const existing = catalog.find(
      (c) =>
        c.genus.toLowerCase() === taxon.queryName.toLowerCase() ||
        c.speciesName.toLowerCase() === taxon.queryName.toLowerCase(),
    );
    if (existing) {
      setSelectedId(existing.id);
      return;
    }

    setImportingTaxon(taxon.queryName);
    setPbdbError(null);
    try {
      const found = await lookupTaxonInPbdb(taxon.queryName);
      if (found.length === 0) {
        setPbdbError(
          `No PBDB/3D match found for "${taxon.queryName}". Try another taxon or search PBDB manually.`,
        );
        return;
      }
      setPbdbResults((prev) => {
        const merged = [...found, ...prev];
        const seen = new Set<string>();
        return merged.filter((item) => {
          if (seen.has(item.id)) return false;
          seen.add(item.id);
          return true;
        });
      });
      setSelectedId(found[0].id);
    } catch {
      setPbdbError(`Failed to import "${taxon.queryName}" from PBDB.`);
    } finally {
      setImportingTaxon(null);
    }
  };

  const handleBatchImportVisible = async (limit = 10) => {
    const candidates = filteredWikiTaxa
      .filter((t) => !catalogNameSet.has(t.queryName.toLowerCase()))
      .slice(0, limit);
    if (candidates.length === 0) return;

    batchCancelRef.current = false;
    setBatchStatus({ running: true, done: 0, total: candidates.length });

    let firstImportedId: string | null = null;
    for (let i = 0; i < candidates.length; i++) {
      if (batchCancelRef.current) break;
      try {
        const found = await lookupTaxonInPbdb(candidates[i].queryName);
        if (found[0]) {
          onAddPbdbSpecies(found[0]);
          if (!firstImportedId) firstImportedId = found[0].id;
        }
      } catch {
        // Continue batch on single taxon error
      }
      setBatchStatus({ running: true, done: i + 1, total: candidates.length });
    }

    if (firstImportedId) setSelectedId(firstImportedId);
    setBatchStatus(null);
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="field-guide-title"
    >
      <div
        className="w-full max-w-[1260px] h-[88vh] bg-[#14110e] border border-white/12 rounded-xl flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-white/10">
          <div>
            <h2
              id="field-guide-title"
              className="font-display text-xl font-semibold text-[#f5f0e6]"
            >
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
          {/* Left Column */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-white/10 flex flex-col min-h-0">
            {/* Mode Switcher: Catalog vs Wikipedia Prehistoric Lists */}
            <div className="px-4 pt-3 pb-2 border-b border-white/10 flex gap-1.5">
              <button
                type="button"
                onClick={() => setSidebarMode('catalog')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  sidebarMode === 'catalog'
                    ? 'bg-[#d9822b] text-[#0f0d0b]'
                    : 'bg-white/5 text-[#a89f91] hover:text-[#f5f0e6]'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                <span>Catalog ({catalog.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSidebarMode('wiki_lists')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  sidebarMode === 'wiki_lists'
                    ? 'bg-[#214f5c] text-[#f5f0e6]'
                    : 'bg-white/5 text-[#a89f91] hover:text-[#f5f0e6]'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Wikipedia Lists</span>
              </button>
            </div>

            {sidebarMode === 'catalog' ? (
              <>
                <div className="p-4 space-y-3 border-b border-white/10">
                  {/* Built-in Catalog Search */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#a89f91] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder={`Filter ${catalog.length} genera, clades, or rigs...`}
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
                    <label
                      htmlFor="pbdb-taxon-input"
                      className="text-[11px] text-[#a89f91] flex items-center gap-1.5 mb-1.5"
                    >
                      <Globe className="w-3.5 h-3.5 text-[#38a3b8]" />
                      <span>PBDB + Wikipedia Global Taxon Discovery</span>
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        id="pbdb-taxon-input"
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
                  {unsavedPbdbResults.length > 0 && (
                    <div className="bg-[#162126]/60">
                      <div className="px-4 py-1.5 text-[11px] text-[#7cc8d6] font-medium flex items-center justify-between">
                        <span>PBDB Live Results ({unsavedPbdbResults.length})</span>
                        <button
                          type="button"
                          onClick={() => setPbdbResults([])}
                          className="text-[#a89f91] hover:text-[#f5f0e6]"
                        >
                          Clear
                        </button>
                      </div>
                      {unsavedPbdbResults.map((sp) => (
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
                            {sp.clade} · {sp.rigTemplate.replaceAll('_', ' ')} · {sp.habitat}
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
                      No built-in species match that filter. Try querying PBDB or Wikipedia Lists.
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* Wikipedia Prehistoric Lists Browser & Importer */
              <>
                <div className="p-4 space-y-2.5 border-b border-white/10">
                  {/* Category Selector */}
                  <div className="space-y-1">
                    <label
                      htmlFor="wiki-category-select"
                      className="text-[11px] text-[#a89f91] block"
                    >
                      Prehistoric List Category
                    </label>
                    <select
                      id="wiki-category-select"
                      value={selectedCategoryId}
                      onChange={(e) => {
                        const catId = e.target.value;
                        setSelectedCategoryId(catId);
                        const cat = WIKI_PREHISTORIC_CATEGORIES.find(
                          (c) => c.id === catId,
                        );
                        if (cat?.lists[0]) {
                          void loadWikiList(cat.lists[0]);
                        }
                      }}
                      className="w-full bg-[#1d1915] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-[#f5f0e6] focus:outline-none focus:border-[#38a3b8]"
                    >
                      {WIKI_PREHISTORIC_CATEGORIES.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label} ({cat.lists.length})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* List Selector inside Category */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="wiki-list-select"
                        className="text-[11px] text-[#a89f91]"
                      >
                        Wikipedia List Page
                      </label>
                      <a
                        href={`https://en.wikipedia.org/wiki/${encodeURIComponent(
                          (wikiListData?.resolvedTitle || selectedWikiList).replaceAll(' ', '_'),
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-[#7cc8d6] hover:underline flex items-center gap-1"
                      >
                        <span>Open Wiki</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <select
                      id="wiki-list-select"
                      value={
                        activeCategory.lists.includes(selectedWikiList)
                          ? selectedWikiList
                          : ''
                      }
                      onChange={(e) => {
                        if (e.target.value) void loadWikiList(e.target.value);
                      }}
                      className="w-full bg-[#1d1915] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-[#f5f0e6] focus:outline-none focus:border-[#38a3b8]"
                    >
                      {!activeCategory.lists.includes(selectedWikiList) && (
                        <option value="">{selectedWikiList}</option>
                      )}
                      {activeCategory.lists.map((title) => (
                        <option key={title} value={title}>
                          {title}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Custom Wikipedia List / Article Title Input */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void loadWikiList(customWikiListInput);
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      type="text"
                      value={customWikiListInput}
                      onChange={(e) => setCustomWikiListInput(e.target.value)}
                      placeholder="Or enter any Wikipedia list title..."
                      className="flex-1 bg-[#1d1915] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-[#f5f0e6] placeholder:text-[#787066] focus:outline-none focus:border-[#38a3b8]"
                    />
                    <button
                      type="submit"
                      disabled={wikiListLoading}
                      className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#214f5c] hover:bg-[#2a6575] text-[#f5f0e6] transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      Go
                    </button>
                  </form>

                  {/* Filter within loaded Wikipedia list + Batch Import */}
                  <div className="flex items-center gap-1.5 pt-1">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-[#a89f91] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={wikiListFilter}
                        onChange={(e) => setWikiListFilter(e.target.value)}
                        placeholder={`Filter ${wikiListData?.taxa.length ?? 0} extracted taxa...`}
                        className="w-full bg-[#1d1915] border border-white/10 rounded-md pl-8 pr-2.5 py-1.5 text-xs text-[#f5f0e6] placeholder:text-[#787066] focus:outline-none focus:border-[#d9822b]"
                      />
                    </div>
                    {batchStatus?.running ? (
                      <button
                        type="button"
                        onClick={() => {
                          batchCancelRef.current = true;
                        }}
                        className="px-2.5 py-1.5 rounded-md text-[11px] font-medium bg-[#5c2b21] text-[#f5f0e6] whitespace-nowrap"
                      >
                        Cancel ({batchStatus.done}/{batchStatus.total})
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={filteredWikiTaxa.length === 0 || wikiListLoading}
                        onClick={() => void handleBatchImportVisible(10)}
                        title="Import the first 10 filtered taxa into your Field Guide"
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-medium bg-white/10 hover:bg-white/15 text-[#f5f0e6] transition-colors whitespace-nowrap disabled:opacity-40"
                      >
                        <Download className="w-3 h-3 text-[#7cc8d6]" />
                        <span>Import 10</span>
                      </button>
                    )}
                  </div>

                  {(wikiListError || pbdbError) && (
                    <p className="text-[11px] text-[#e0985c]">
                      {wikiListError || pbdbError}
                    </p>
                  )}
                </div>

                {/* Extracted Wikipedia Sub-lists & Taxa */}
                <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
                  {wikiListLoading ? (
                    <div className="p-8 flex flex-col items-center justify-center gap-2 text-xs text-[#a89f91]">
                      <Loader2 className="w-5 h-5 animate-spin text-[#38a3b8]" />
                      <span>Extracting genera from Wikipedia...</span>
                    </div>
                  ) : (
                    <>
                      {wikiListData && wikiListData.subLists.length > 0 && (
                        <div className="p-3 bg-[#162126]/50 space-y-1.5">
                          <div className="text-[11px] font-medium text-[#7cc8d6]">
                            Linked Sub-lists ({wikiListData.subLists.length})
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {wikiListData.subLists.map((sub) => (
                              <button
                                key={sub}
                                type="button"
                                onClick={() => void loadWikiList(sub)}
                                className="px-2 py-1 rounded bg-white/5 hover:bg-[#214f5c] text-[11px] text-[#dcd4c6] transition-colors text-left"
                              >
                                {sub}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {filteredWikiTaxa.map((taxon) => {
                        const inCatalog = catalogNameSet.has(
                          taxon.queryName.toLowerCase(),
                        );
                        const isImporting = importingTaxon === taxon.queryName;
                        const isSelected =
                          selectedSpecies?.genus.toLowerCase() ===
                            taxon.queryName.toLowerCase() ||
                          selectedSpecies?.speciesName.toLowerCase() ===
                            taxon.queryName.toLowerCase();

                        return (
                          <button
                            key={taxon.queryName}
                            type="button"
                            disabled={isImporting}
                            onClick={() => void handleImportWikiTaxon(taxon)}
                            className={`w-full text-left px-4 py-2 transition-colors flex items-center justify-between gap-2 ${
                              isSelected
                                ? 'bg-[#214f5c]/40'
                                : 'hover:bg-white/[0.04]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div
                                className={`text-sm text-[#f5f0e6] truncate ${
                                  taxon.isItalicized ? 'italic' : ''
                                }`}
                              >
                                {taxon.displayName}
                              </div>
                              <div className="text-[11px] text-[#a89f91] truncate">
                                {inCatalog
                                  ? 'In Field Guide · Click to inspect'
                                  : 'Click to import via PBDB + 3D rig'}
                              </div>
                            </div>
                            <span className="shrink-0 text-[11px]">
                              {isImporting ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#38a3b8]" />
                              ) : inCatalog ? (
                                <Check className="w-3.5 h-3.5 text-[#63a375]" />
                              ) : (
                                <span className="text-[#7cc8d6]">Import</span>
                              )}
                            </span>
                          </button>
                        );
                      })}

                      {!wikiListLoading &&
                        wikiListData &&
                        filteredWikiTaxa.length === 0 && (
                          <div className="p-6 text-center text-xs text-[#a89f91]">
                            No taxa match "{wikiListFilter}".
                          </div>
                        )}
                    </>
                  )}
                </div>
              </>
            )}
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
                      {selectedSpecies.rigTemplate.replaceAll('_', ' ')} rig
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{selectedSpecies.ageMa}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {selectedSpecies.isPbdbDiscovered &&
                    !catalogIdSet.has(selectedSpecies.id) && (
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
                        !catalogIdSet.has(selectedSpecies.id)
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

                {/* Viewport Overlay Controls */}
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
                    {!selectedSpecies.isCustomBbmodel && (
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
                    )}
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
                    {selectedSpecies.habitat} · {selectedSpecies.diet.replaceAll('_', ' ')}
                  </div>
                </div>
                <div>
                  <div className="text-[#a89f91]">Stratum</div>
                  <div className="mt-0.5 text-sm font-medium text-[#f5f0e6] truncate">
                    {ERAS[selectedSpecies.era]?.name ?? selectedSpecies.era}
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
