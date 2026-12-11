import React from 'react';
import { Sparkles } from 'lucide-react';

interface MotionBadgeProps {
  children: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}

/**
 * Animated pill badge with gentle floating levitation, specular shimmer sweep,
 * breathing glow aura, and twinkling icon motion. Respects prefers-reduced-motion.
 */
export const MotionBadge: React.FC<MotionBadgeProps> = ({
  children,
  icon,
  className = '',
}) => {
  const badgeIcon = icon ?? (
    <Sparkles className="w-3.5 h-3.5 relative z-10 animate-sparkle-twinkle" />
  );

  return (
    <span className="inline-flex group transition-transform duration-300 ease-out hover:scale-[1.03]">
      <span
        className={`relative overflow-hidden inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#175CFF] bg-gradient-to-r from-[#EDF4FF] via-[#DCE8FF] to-[#EDF4FF] bg-[length:200%_100%] border border-[#175CFF]/20 px-3.5 py-1 rounded-full motion-badge-pill transition-colors duration-300 group-hover:border-[#175CFF]/40 ${className}`}
      >
        {/* Specular shimmer sweep */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/80 to-transparent animate-badge-shimmer"
        />

        {/* Twinkling icon with subtle luminous halo */}
        <span className="relative inline-flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:rotate-12">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-[#175CFF]/20 blur-[3px] animate-pulse"
          />
          {badgeIcon}
        </span>

        <span className="relative z-10">{children}</span>
      </span>
    </span>
  );
};
