import React, { useEffect, useState } from 'react';
import {
  Armchair,
  BookOpen,
  Briefcase,
  Coffee,
  Dumbbell,
  Footprints,
  Laptop,
  Package,
  Shirt,
  Sparkles,
  UtensilsCrossed,
  Wrench,
} from 'lucide-react';

interface ProductVisualProps {
  imageUrl?: string;
  visualKey?: string;
  title: string;
  className?: string;
}

const VISUAL_MAP: Record<
  string,
  { bg: string; icon: React.ComponentType<{ className?: string }>; accent: string; label: string }
> = {
  laptop: { bg: 'from-slate-50 to-blue-50', icon: Laptop, accent: 'text-[#0B5ED7]', label: 'Laptop' },
  fashion: { bg: 'from-blue-50 to-indigo-50', icon: Shirt, accent: 'text-[#1E3A8A]', label: 'Apparel' },
  polo: { bg: 'from-sky-50 to-blue-100', icon: Shirt, accent: 'text-[#0B5ED7]', label: 'Polo' },
  cookware: { bg: 'from-slate-50 to-emerald-50', icon: UtensilsCrossed, accent: 'text-teal-700', label: 'Cookware' },
  beauty: { bg: 'from-rose-50 to-amber-50', icon: Sparkles, accent: 'text-rose-600', label: 'Skincare' },
  sports: { bg: 'from-amber-50 to-emerald-50', icon: Dumbbell, accent: 'text-emerald-700', label: 'Sports' },
  books: { bg: 'from-indigo-50 to-sky-50', icon: BookOpen, accent: 'text-indigo-700', label: 'Books' },
  tools: { bg: 'from-amber-50 to-slate-100', icon: Wrench, accent: 'text-amber-700', label: 'Tools' },
  furniture: { bg: 'from-slate-50 to-slate-200/70', icon: Armchair, accent: 'text-slate-700', label: 'Furniture' },
  shoes: { bg: 'from-sky-50 to-slate-100', icon: Footprints, accent: 'text-[#0B5ED7]', label: 'Footwear' },
  appliance: { bg: 'from-slate-50 to-cyan-50', icon: Coffee, accent: 'text-slate-800', label: 'Appliance' },
  office: { bg: 'from-blue-50 to-slate-100', icon: Briefcase, accent: 'text-[#0A3A82]', label: 'Office' },
};

export const ProductVisual: React.FC<ProductVisualProps> = ({
  imageUrl,
  visualKey,
  title,
  className = 'w-full h-full object-contain',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  if (imageUrl && !imgFailed) {
    return (
      <img
        src={imageUrl}
        alt={title}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={className}
      />
    );
  }

  const preset = (visualKey && VISUAL_MAP[visualKey]) || {
    bg: 'from-slate-50 to-blue-50/70',
    icon: Package,
    accent: 'text-[#0B5ED7]',
    label: 'Product',
  };
  const Icon = preset.icon;

  return (
    <div
      className={`w-full h-full rounded-xl bg-gradient-to-br ${preset.bg} flex flex-col items-center justify-center p-4 text-center select-none`}
    >
      <div className="w-16 h-16 rounded-2xl bg-white shadow-sm flex items-center justify-center mb-2 border border-slate-100">
        <Icon className={`w-8 h-8 ${preset.accent}`} />
      </div>
      <span className="text-[11px] font-medium text-slate-500 tracking-wide">{preset.label}</span>
    </div>
  );
};
