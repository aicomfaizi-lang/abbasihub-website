import React from 'react';
import { useSiteConfig } from '../context/SiteConfigContext';

interface BrandLogoMarkProps {
  className?: string;
  textClassName?: string;
  backgroundColor?: string;
  textColor?: string;
  useCustomImage?: boolean;
}

/**
 * Renders the custom uploaded Website Logo if configured, otherwise renders
 * a rounded badge showing the first letter (initial) of the active Website Name.
 */
export const BrandLogoMark: React.FC<BrandLogoMarkProps> = ({
  className = 'w-9 h-9 rounded-xl',
  textClassName = 'text-base sm:text-lg font-display font-extrabold',
  backgroundColor,
  textColor = '#ffffff',
  useCustomImage = true,
}) => {
  const { config, websiteName, websiteInitial } = useSiteConfig();
  const logoUrl = useCustomImage ? (config.header.logoImage || '').trim() : '';

  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={websiteName}
        className={`${className} object-cover shadow-sm shrink-0 bg-white`}
      />
    );
  }

  return (
    <div
      aria-label={websiteName}
      className={`${className} flex items-center justify-center shadow-sm shrink-0 select-none`}
      style={{
        backgroundColor: backgroundColor || config.theme.mainColor || '#0B5ED7',
        color: textColor,
      }}
    >
      <span className={`${textClassName} leading-none`}>{websiteInitial}</span>
    </div>
  );
};
