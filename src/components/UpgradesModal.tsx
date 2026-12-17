import { Check, Sparkles, X } from 'lucide-react';
import type { PlayerUpgrades, UpgradeItem } from '../types/paleo';
import { UPGRADE_CATALOG } from '../data/drumhellerSpecies';

interface UpgradesModalProps {
  xp: number;
  upgrades: PlayerUpgrades;
  onPurchase: (item: UpgradeItem) => void;
  onClose: () => void;
}

export default function UpgradesModal({
  xp,
  upgrades,
  onPurchase,
  onClose,
}: UpgradesModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4 sm:p-6">
      <div className="w-full max-w-[780px] max-h-[84vh] bg-[#14110e] border border-white/12 rounded-xl flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#f5f0e6]">
              Field Equipment & Upgrades
            </h2>
            <p className="text-xs text-[#a89f91] mt-0.5 font-mono-tabular">
              Available Research XP: <span className="text-[#eab354] font-semibold">{xp} XP</span> · Earn XP by scanning fauna and excavating amber outcrops
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#a89f91] hover:text-[#f5f0e6] hover:bg-white/10 transition-colors"
            aria-label="Close Upgrades"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {UPGRADE_CATALOG.map((item) => {
            const owned = upgrades[item.id];
            const canAfford = xp >= item.costXp;

            return (
              <div
                key={item.id}
                className={`rounded-lg border p-5 flex flex-col justify-between gap-4 ${
                  owned
                    ? 'bg-[#192019] border-[#63a375]/40'
                    : 'bg-[#191512] border-white/10'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#eab354] font-mono-tabular font-medium">
                      {owned ? 'Equipped' : `${item.costXp} XP`}
                    </span>
                    <span className="text-[#a89f91]">{item.effectLabel}</span>
                  </div>
                  <h3 className="font-display text-base font-semibold text-[#f5f0e6]">
                    {item.name}
                  </h3>
                  <p className="text-xs leading-relaxed text-[#a89f91]">
                    {item.description}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={owned || !canAfford}
                  onClick={() => onPurchase(item)}
                  className={`w-full flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-semibold transition-colors ${
                    owned
                      ? 'bg-[#63a375]/20 text-[#9ad1a9] cursor-default'
                      : canAfford
                        ? 'bg-[#d9822b] hover:bg-[#e58f38] text-[#0f0d0b]'
                        : 'bg-white/5 text-[#70685d] cursor-not-allowed'
                  }`}
                >
                  {owned ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Unlocked</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {canAfford
                          ? `Unlock (${item.costXp} XP)`
                          : `Need ${item.costXp - xp} more XP`}
                      </span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
