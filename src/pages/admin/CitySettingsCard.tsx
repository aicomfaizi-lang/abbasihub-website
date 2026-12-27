import React, { useState } from 'react';
import { Loader2, MapPin, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { DEFAULT_CITIES, normalizeCityList } from '../../lib/nearbyBazaar';
import { safeArray } from '../../lib/safeArrays';

interface CitySettingsCardProps {
  cities?: string[];
  onSaveCities: (cities: string[]) => Promise<void>;
  showToast: (text: string, type?: 'success' | 'error' | 'info') => void;
}

export const CitySettingsCard: React.FC<CitySettingsCardProps> = ({
  cities,
  onSaveCities,
  showToast,
}) => {
  const safeCities = safeArray<string>(cities);
  const [newCity, setNewCity] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCity.trim().slice(0, 60);
    if (clean.length < 2) {
      showToast('Please enter a valid city name.', 'error');
      return;
    }
    if (safeCities.some((c) => String(c || '').toLowerCase() === clean.toLowerCase())) {
      showToast(`"${clean}" is already in the city list.`, 'info');
      return;
    }
    setSaving(true);
    try {
      const next = normalizeCityList([...safeCities, clean]);
      await onSaveCities(next);
      setNewCity('');
      showToast(`Added "${clean}" to cities list.`, 'success');
    } catch {
      showToast('Could not save city list.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (cityToRemove: string) => {
    if (safeCities.length <= 1) {
      showToast('At least one city must remain in the list.', 'error');
      return;
    }
    setSaving(true);
    try {
      const next = safeCities.filter((c) => c !== cityToRemove);
      await onSaveCities(next);
      showToast(`Removed "${cityToRemove}".`, 'info');
    } catch {
      showToast('Could not update city list.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    try {
      await onSaveCities([...DEFAULT_CITIES]);
      showToast('Restored default cities list.', 'success');
    } catch {
      showToast('Could not reset city list.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#0B5ED7]" />
            Nearby Sellers — Suggested Cities
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage suggested cities shown in seller profiles and the buyer &ldquo;All Locations&rdquo; header selector.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleReset()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer shrink-0 disabled:opacity-50"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Defaults
        </button>
      </div>

      <form onSubmit={(e) => void handleAdd(e)} className="flex gap-2">
        <input
          type="text"
          value={newCity}
          onChange={(e) => setNewCity(e.target.value)}
          placeholder="Add a city (e.g. Abbottabad)"
          maxLength={60}
          className="flex-1 h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0B5ED7] text-sm outline-none"
        />
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#0B5ED7] hover:bg-[#094BB0] text-white text-xs font-bold cursor-pointer shrink-0 disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
          Add City
        </button>
      </form>

      <div className="flex flex-wrap gap-2">
        {safeCities.length === 0 ? (
          <p className="text-xs text-slate-400 py-1">No items yet</p>
        ) : (
          safeCities.map((city) => (
            <span
              key={city}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800"
            >
              <MapPin className="w-3 h-3 text-[#0B5ED7]" />
              {city}
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleRemove(city)}
                aria-label={`Remove ${city}`}
                className="ml-0.5 text-slate-400 hover:text-red-600 cursor-pointer disabled:opacity-40"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </span>
          ))
        )}
      </div>
    </div>
  );
};
