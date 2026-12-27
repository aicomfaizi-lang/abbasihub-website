import React from 'react';
import { Award, Crown, ShieldCheck, Store } from 'lucide-react';
import { SellerBadgeLevel, SellerBadgeLevelConfig } from '../types/marketplace';

interface SellerBadgePillProps {
  level: SellerBadgeLevel;
  config: SellerBadgeLevelConfig;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export const SellerBadgePill: React.FC<SellerBadgePillProps> = ({
  level,
  config,
  size = 'xs',
  className = '',
}) => {
  const isPremium = level === 4;
  const color = config.color || '#64748B';

  const sizeCls =
    size === 'md'
      ? 'px-2.5 py-1 text-xs gap-1.5 rounded-full'
      : size === 'sm'
      ? 'px-2 py-0.5 text-[10px] gap-1 rounded-full'
      : 'px-1.5 py-0.5 text-[9px] gap-1 rounded-full';

  const iconCls = size === 'md' ? 'w-3.5 h-3.5' : size === 'sm' ? 'w-3 h-3' : 'w-2.5 h-2.5';

  const Icon =
    level === 4 ? Crown : level === 3 ? ShieldCheck : level === 2 ? Award : Store;

  if (isPremium) {
    return (
      <span
        title={`${config.name} (Level ${level})`}
        className={`inline-flex items-center font-bold whitespace-nowrap shrink-0 border border-amber-300/90 text-amber-950 bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-300 shadow-[0_1px_8px_rgba(217,119,6,0.32)] ${sizeCls} ${className}`}
      >
        <Icon className={`${iconCls} text-amber-800 shrink-0`} />
        <span>{config.name}</span>
      </span>
    );
  }

  return (
    <span
      title={`${config.name} (Level ${level})`}
      style={{
        color,
        backgroundColor: `${color}15`,
        borderColor: `${color}45`,
      }}
      className={`inline-flex items-center font-bold whitespace-nowrap shrink-0 border ${sizeCls} ${className}`}
    >
      <Icon className={`${iconCls} shrink-0`} />
      <span>{config.name}</span>
    </span>
  );
};
