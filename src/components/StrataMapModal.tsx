import { Compass, Layers, X } from 'lucide-react';
import type { EraId, SpeciesEntry } from '../types/paleo';
import { ERA_LIST } from '../data/drumhellerSpecies';

interface StrataMapModalProps {
  activeEra: EraId;
  catalog: SpeciesEntry[];
  scannedIds: string[];
  onSelectEra: (era: EraId) => void;
  onClose: () => void;
}

export default function StrataMapModal({
  activeEra,
  catalog,
  scannedIds,
  onSelectEra,
  onClose,
}: StrataMapModalProps) {
  const scannedSet = new Set(scannedIds);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4 sm:p-6">
      <div className="w-full max-w-[920px] max-h-[85vh] bg-[#14110e] border border-white/12 rounded-xl flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#f5f0e6]">
              Geological Strata Time-Rift Map
            </h2>
            <p className="text-xs text-[#a89f91] mt-0.5">
              Traverse across deep-time formations. Switching worlds flushes and disposes previous terrain chunks cleanly.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#a89f91] hover:text-[#f5f0e6] hover:bg-white/10 transition-colors"
            aria-label="Close Strata Map"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {ERA_LIST.map((era) => {
            const eraSpecies = catalog.filter((s) => s.era === era.id);
            const eraScanned = eraSpecies.filter((s) => scannedSet.has(s.id)).length;
            const isActive = era.id === activeEra;

            return (
              <div
                key={era.id}
                className={`rounded-lg border p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isActive
                    ? 'bg-[#1f1914] border-[#d9822b]/70'
                    : 'bg-[#191512] border-white/10 hover:border-white/20'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#a89f91]">
                    <span className="font-mono-tabular" style={{ color: era.accentHex }}>
                      {era.ageMa}
                    </span>
                    <span className="font-mono-tabular">
                      {eraScanned} / {eraSpecies.length} scanned
                    </span>
                  </div>

                  <h3 className="font-display text-lg font-semibold text-[#f5f0e6]">
                    {era.name}
                  </h3>
                  <div className="text-xs text-[#dcd4c6]">
                    {era.period} · {era.formation}
                  </div>
                  <p className="text-xs leading-relaxed text-[#a89f91]">
                    {era.description}
                  </p>
                </div>

                <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
                  <div className="text-[11px] text-[#a89f91] flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5" style={{ color: era.accentHex }} />
                    <span>
                      {era.id === 'bearpaw_sea' ? 'High Reef Sea Plane' : 'Badlands / River Basin'}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={isActive}
                    onClick={() => {
                      onSelectEra(era.id);
                      onClose();
                    }}
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-white/10 text-[#a89f91] cursor-default'
                        : 'bg-[#d9822b] hover:bg-[#e58f38] text-[#0f0d0b]'
                    }`}
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>{isActive ? 'Current Formation' : 'Travel to Stratum'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
