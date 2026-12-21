import React from 'react';
import { BadgeCheck } from 'lucide-react';

interface VerifiedBadgeProps {
  showLabel?: boolean;
  size?: 'sm' | 'md';
}

export const VerifiedBadge: React.FC<VerifiedBadgeProps> = ({
  showLabel = false,
  size = 'sm',
}) => {
  const iconCls = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  return (
    <span
      title="Verified Seller"
      className="inline-flex items-center gap-1 shrink-0 align-middle"
    >
      <BadgeCheck
        className={`${iconCls} text-white fill-[#0B5ED7] shrink-0`}
        aria-label="Verified Seller"
      />
      {showLabel && (
        <span className="text-xs font-semibold text-[#0B5ED7]">Verified</span>
      )}
    </span>
  );
};
