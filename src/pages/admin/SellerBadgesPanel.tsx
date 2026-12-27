import React, { useEffect, useState } from 'react';
import {
  Award,
  Crown,
  Loader2,
  MessageSquare,
  RotateCcw,
  Save,
  ShieldCheck,
  Store,
  UserCheck,
} from 'lucide-react';
import {
  ProductReview,
  SellerBadgeConfig,
  SellerBadgeLevel,
  SellerBadgeLevelConfig,
  SellerOrder,
  SellerStore,
} from '../../types/marketplace';
import {
  DEFAULT_SELLER_BADGE_CONFIG,
  normalizeSellerBadgeConfig,
  resolveEffectiveSellerBadge,
} from '../../lib/sellerBadges';
import { SellerBadgePill } from '../../components/SellerBadgePill';
import { safeArray } from '../../lib/safeArrays';

interface SellerBadgesPanelProps {
  badgeConfig: SellerBadgeConfig;
  sellers: SellerStore[];
  sellerOrders: SellerOrder[];
  reviews: ProductReview[];
  onSaveConfig: (next: SellerBadgeConfig) => Promise<void>;
  onAssignManualBadge: (sellerId: string, level: SellerBadgeLevel) => Promise<void>;
  onRemoveManualBadge: (sellerId: string) => Promise<void>;
}

const COLOR_SWATCHES = [
  '#64748B',
  '#0B5ED7',
  '#059669',
  '#D97706',
  '#7C3AED',
  '#DB2777',
  '#DC2626',
  '#0891B2',
];

export const SellerBadgesPanel: React.FC<SellerBadgesPanelProps> = ({
  badgeConfig,
  sellers,
  sellerOrders,
  reviews,
  onSaveConfig,
  onAssignManualBadge,
  onRemoveManualBadge,
}) => {
  const [draft, setDraft] = useState<SellerBadgeConfig>(() =>
    normalizeSellerBadgeConfig(badgeConfig),
  );
  const [saving, setSaving] = useState(false);
  const [updatingSellerId, setUpdatingSellerId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    setDraft(normalizeSellerBadgeConfig(badgeConfig));
  }, [badgeConfig]);

  const updateLevelField = <K extends keyof SellerBadgeLevelConfig>(
    level: SellerBadgeLevel,
    field: K,
    value: SellerBadgeLevelConfig[K],
  ) => {
    setDraft((prev) => ({
      ...prev,
      levels: safeArray(prev?.levels).map((item) =>
        item.level === level ? { ...item, [field]: value } : item,
      ),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveConfig(draft);
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setDraft(normalizeSellerBadgeConfig(DEFAULT_SELLER_BADGE_CONFIG));
  };

  const handleManualAssign = async (sellerId: string, level: SellerBadgeLevel) => {
    setUpdatingSellerId(sellerId);
    try {
      await onAssignManualBadge(sellerId, level);
    } finally {
      setUpdatingSellerId(null);
    }
  };

  const handleRemoveOverride = async (sellerId: string) => {
    setUpdatingSellerId(sellerId);
    try {
      await onRemoveManualBadge(sellerId);
    } finally {
      setUpdatingSellerId(null);
    }
  };

  const safeLevels = safeArray(draft?.levels);
  const safeSellers = safeArray(sellers);
  const safeSellerOrders = safeArray(sellerOrders);
  const safeReviews = safeArray(reviews);

  const filteredSellers = safeSellers.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (s.storeName || '').toLowerCase().includes(q) ||
      (s.sellerId || '').toLowerCase().includes(q) ||
      (s.city || '').toLowerCase().includes(q)
    );
  });

  const levelIcon = (lvl: SellerBadgeLevel) => {
    if (lvl === 4) return <Crown className="w-4 h-4 text-amber-600" />;
    if (lvl === 3) return <ShieldCheck className="w-4 h-4 text-emerald-600" />;
    if (lvl === 2) return <Award className="w-4 h-4 text-[#0B5ED7]" />;
    return <Store className="w-4 h-4 text-slate-500" />;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl text-slate-900">
            Seller Badges
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure the 4 automatic seller badge levels, WhatsApp &amp; chat unlock thresholds, and manual seller overrides.
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetDefaults}
          className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Defaults
        </button>
      </div>

      {/* Level Configuration Form */}
      <form onSubmit={handleSave} className="space-y-5">
        {safeLevels.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-400">
            No items yet
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {safeLevels.map((lvl) => (
            <div
              key={lvl.level}
              className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2 min-w-0">
                  {levelIcon(lvl.level)}
                  <span className="font-display font-bold text-sm text-slate-900">
                    Level {lvl.level}
                  </span>
                </div>
                <SellerBadgePill level={lvl.level} config={lvl} size="sm" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Badge Name
                  </label>
                  <input
                    required
                    maxLength={40}
                    value={lvl.name}
                    onChange={(e) => updateLevelField(lvl.level, 'name', e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-900 outline-none focus:border-[#0B5ED7]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Badge Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={lvl.color}
                      onChange={(e) => updateLevelField(lvl.level, 'color', e.target.value)}
                      className="w-9 h-9 rounded-lg border border-slate-200 cursor-pointer p-0.5 bg-white shrink-0"
                      aria-label={`Level ${lvl.level} color`}
                    />
                    <input
                      value={lvl.color}
                      onChange={(e) => updateLevelField(lvl.level, 'color', e.target.value)}
                      pattern="^#[0-9a-fA-F]{6}$"
                      maxLength={7}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-mono text-slate-800 outline-none focus:border-[#0B5ED7]"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => updateLevelField(lvl.level, 'color', hex)}
                    style={{ backgroundColor: hex }}
                    aria-label={`Set color ${hex}`}
                    className={`w-5 h-5 rounded-full cursor-pointer border-2 transition-transform hover:scale-110 ${
                      lvl.color.toLowerCase() === hex.toLowerCase()
                        ? 'border-slate-900 ring-2 ring-slate-300'
                        : 'border-white shadow-2xs'
                    }`}
                  />
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Min Orders
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={lvl.minCompletedOrders}
                    onChange={(e) =>
                      updateLevelField(
                        lvl.level,
                        'minCompletedOrders',
                        Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      )
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs tabular-nums outline-none focus:border-[#0B5ED7]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Min Rating
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    step={0.1}
                    value={lvl.minRating}
                    onChange={(e) =>
                      updateLevelField(
                        lvl.level,
                        'minRating',
                        Math.min(5, Math.max(0, Number(e.target.value) || 0)),
                      )
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs tabular-nums outline-none focus:border-[#0B5ED7]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Max Cancel %
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    step={1}
                    value={lvl.maxCancelRate}
                    onChange={(e) =>
                      updateLevelField(
                        lvl.level,
                        'maxCancelRate',
                        Math.min(100, Math.max(1, Number(e.target.value) || 100)),
                      )
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs tabular-nums outline-none focus:border-[#0B5ED7]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Benefit Note
                </label>
                <input
                  maxLength={120}
                  value={lvl.benefitLabel}
                  onChange={(e) => updateLevelField(lvl.level, 'benefitLabel', e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs text-slate-700 outline-none focus:border-[#0B5ED7]"
                />
              </div>
            </div>
          ))}
        </div>
        )}

        {/* Unlock Thresholds Row */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1">
                <MessageSquare className="w-3.5 h-3.5 text-[#0B5ED7]" />
                Website Chat starts at
              </label>
              <select
                value={draft.chatStartLevel}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    chatStartLevel: Number(e.target.value) as SellerBadgeLevel,
                  }))
                }
                className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-900 bg-white outline-none focus:border-[#0B5ED7]"
              >
                {safeLevels.map((l) => (
                  <option key={l.level} value={l.level}>
                    Level {l.level} — {l.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                WhatsApp Button starts at
              </label>
              <select
                value={draft.whatsappStartLevel}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    whatsappStartLevel: Number(e.target.value) as SellerBadgeLevel,
                  }))
                }
                className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-900 bg-white outline-none focus:border-[#0B5ED7]"
              >
                {safeLevels.map((l) => (
                  <option key={l.level} value={l.level}>
                    Level {l.level} — {l.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="h-10 px-5 rounded-xl bg-[#0B5ED7] hover:bg-[#094BB0] disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Badge Settings
          </button>
        </div>
      </form>

      {/* Manual Badge Assignment Table */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#0B5ED7]" />
            <h2 className="font-display font-bold text-sm text-slate-900">
              Seller Badges &amp; Manual Overrides
            </h2>
          </div>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search store name or ID..."
            className="h-9 px-3 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#0B5ED7] w-full sm:w-64"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="px-4 py-3">Seller Store</th>
                <th className="px-4 py-3">Completed Orders</th>
                <th className="px-4 py-3">Rating</th>
                <th className="px-4 py-3">Cancel Rate</th>
                <th className="px-4 py-3">Current Badge</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Manual Assign / Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredSellers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    {safeSellers.length === 0 ? 'No items yet' : 'No sellers found.'}
                  </td>
                </tr>
              ) : (
                filteredSellers.map((seller) => {
                  const orders = safeSellerOrders.filter((o) => o.sellerId === seller.sellerId);
                  const revs = safeReviews.filter((r) => r.sellerId === seller.sellerId);
                  const info = resolveEffectiveSellerBadge(seller, draft, revs, orders);
                  const busy = updatingSellerId === seller.sellerId;

                  return (
                    <tr key={seller.sellerId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{seller.storeName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{seller.sellerId}</div>
                      </td>
                      <td className="px-4 py-3 font-semibold tabular-nums text-slate-800">
                        {info.metrics.completedOrders}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-800">
                        {info.metrics.reviewCount > 0
                          ? `${info.metrics.avgRating.toFixed(1)} (${info.metrics.reviewCount})`
                          : 'No reviews'}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <span
                          className={
                            info.metrics.cancelRate >= 10
                              ? 'text-red-600 font-semibold'
                              : 'text-emerald-700 font-semibold'
                          }
                        >
                          {info.metrics.cancelRate.toFixed(1)}%
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <SellerBadgePill level={info.level} config={info.levelConfig} size="sm" />
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            info.isManualOverride
                              ? 'bg-purple-50 text-purple-700 border border-purple-200'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {info.isManualOverride ? 'Manual' : 'Auto'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <select
                            disabled={busy}
                            value={info.isManualOverride ? String(info.level) : ''}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              if (val === 1 || val === 2 || val === 3 || val === 4) {
                                void handleManualAssign(seller.sellerId, val);
                              }
                            }}
                            className="h-8 px-2 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-800 bg-white outline-none focus:border-[#0B5ED7]"
                          >
                            <option value="">Set manual badge...</option>
                            {safeLevels.map((l) => (
                              <option key={l.level} value={l.level}>
                                L{l.level}: {l.name}
                              </option>
                            ))}
                          </select>
                          {info.isManualOverride && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRemoveOverride(seller.sellerId)}
                              className="h-8 px-2.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
                            >
                              {busy ? 'Saving...' : 'Remove'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
