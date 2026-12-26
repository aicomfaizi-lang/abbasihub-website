import React, { useEffect, useState } from 'react';
import {
  PaymentControlKey,
  getPaymentMethodRegistryEntry,
  isSafePaymentLogoUrl,
} from '../lib/paymentMethodRegistry';

interface PaymentMethodLogoProps {
  method: string;
  customLogos?: Partial<Record<PaymentControlKey, string>> | null;
  locked?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PaymentMethodLogoProps['size']>, string> = {
  xs: 'w-5 h-5 rounded-md',
  sm: 'w-6 h-6 rounded-md',
  md: 'w-7 h-7 rounded-lg',
  lg: 'w-9 h-9 rounded-lg',
};

export const PaymentMethodLogo: React.FC<PaymentMethodLogoProps> = ({
  method,
  customLogos,
  locked = false,
  size = 'sm',
  className = '',
}) => {
  const entry = getPaymentMethodRegistryEntry(method);
  const customUrl = entry && customLogos?.[entry.key] && isSafePaymentLogoUrl(customLogos[entry.key])
    ? customLogos[entry.key]!
    : '';
  const defaultUrl = entry?.defaultLogoUrl || '';

  const [stage, setStage] = useState<'custom' | 'default' | 'text'>(
    customUrl ? 'custom' : defaultUrl ? 'default' : 'text',
  );

  useEffect(() => {
    setStage(customUrl ? 'custom' : defaultUrl ? 'default' : 'text');
  }, [customUrl, defaultUrl]);

  const activeSrc = stage === 'custom' ? customUrl : stage === 'default' ? defaultUrl : '';
  const label = entry?.name || method;

  if (!activeSrc || stage === 'text') {
    return (
      <span
        className={`${SIZE_CLASSES[size]} inline-flex items-center justify-center shrink-0 border border-slate-200 bg-white text-[9px] font-extrabold text-slate-700 uppercase ${
          locked ? 'grayscale opacity-60' : ''
        } ${className}`}
        aria-hidden="true"
      >
        {(entry?.shortName || method).slice(0, 2)}
      </span>
    );
  }

  return (
    <span
      className={`${SIZE_CLASSES[size]} inline-flex items-center justify-center shrink-0 bg-white overflow-hidden border border-slate-200/80 ${
        locked ? 'grayscale opacity-60' : ''
      } ${className}`}
    >
      <img
        src={activeSrc}
        alt={label}
        loading="lazy"
        decoding="async"
        onError={() => {
          if (stage === 'custom' && defaultUrl) {
            setStage('default');
          } else {
            setStage('text');
          }
        }}
        className="w-full h-full object-contain block"
      />
    </span>
  );
};
