import { useId } from 'react';

interface CosmosCoinProps {
  size?: number;
  className?: string;
  glow?: boolean;
}

/**
 * Custom metallic celestial coin emblem for Escale Arcadia's Cosmos currency.
 * Uses a beveled gold rim, engraved inner face, tilted orbital ring, and 4-point cosmic star.
 */
export function CosmosCoin({ size = 18, className = '', glow = false }: CosmosCoinProps) {
  const uid = useId().replace(/:/g, '');
  const rimId = `cosmo-rim-${uid}`;
  const faceId = `cosmo-face-${uid}`;
  const starId = `cosmo-star-${uid}`;
  const orbitId = `cosmo-orbit-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`inline-block shrink-0 select-none ${
        glow ? 'drop-shadow-[0_0_8px_rgba(242,184,75,0.55)]' : ''
      } ${className}`}
    >
      <defs>
        {/* Outer beveled gold rim */}
        <linearGradient id={rimId} x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="32%" stopColor="#F5C051" />
          <stop offset="70%" stopColor="#D97706" />
          <stop offset="100%" stopColor="#92400E" />
        </linearGradient>

        {/* Recessed warm gold medallion face with subtle cosmic depth */}
        <radialGradient id={faceId} cx="38%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="38%" stopColor="#EAB308" />
          <stop offset="78%" stopColor="#B45309" />
          <stop offset="100%" stopColor="#78350F" />
        </radialGradient>

        {/* Bright radiant 4-point star */}
        <linearGradient id={starId} x1="16" y1="7" x2="16" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFBEB" />
          <stop offset="55%" stopColor="#FEF08A" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>

        {/* Crisp orbital ring highlight */}
        <linearGradient id={orbitId} x1="6" y1="22" x2="26" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FEF3C7" stopOpacity="0.95" />
          <stop offset="50%" stopColor="#FFFBEB" />
          <stop offset="100%" stopColor="#FDE68A" stopOpacity="0.9" />
        </linearGradient>
      </defs>

      {/* Soft coin thickness edge underneath */}
      <circle cx="16" cy="17" r="14" fill="#78350F" opacity="0.55" />

      {/* Outer milled gold coin body */}
      <circle cx="16" cy="15.5" r="14" fill={`url(#${rimId})`} stroke="#78350F" strokeWidth="0.7" />

      {/* Inner recessed coin face */}
      <circle cx="16" cy="15.5" r="10.8" fill={`url(#${faceId})`} stroke="#FEF3C7" strokeWidth="0.6" strokeOpacity="0.55" />

      {/* Delicate dark rim groove for tactile embossed contrast */}
      <circle
        cx="16"
        cy="15.5"
        r="12.2"
        stroke="#78350F"
        strokeWidth="0.65"
        strokeDasharray="1.6 1.8"
        opacity="0.6"
      />

      {/* Back half of the tilted cosmic orbit */}
      <path
        d="M7.8 18.8C6.9 16.5 9.8 13.0 14.3 11.1C18.8 9.2 23.2 9.5 24.2 11.8"
        stroke="#78350F"
        strokeWidth="1.9"
        strokeLinecap="round"
        opacity="0.45"
      />

      {/* Subtle engraved shadow behind star */}
      <path
        d="M16 7.8L17.9 13.5L23.6 15.8L17.9 18.0L16 23.7L14.1 18.0L8.4 15.8L14.1 13.5L16 7.8Z"
        fill="#78350F"
        opacity="0.42"
      />

      {/* Radiant 4-point Cosmos star */}
      <path
        d="M16 7.2L18.0 13.2L24.0 15.4L18.0 17.6L16 23.6L14.0 17.6L8.0 15.4L14.0 13.2L16 7.2Z"
        fill={`url(#${starId})`}
        stroke="#92400E"
        strokeWidth="0.55"
        strokeLinejoin="round"
      />

      {/* Front sweeping orbital ring crossing the star */}
      <path
        d="M24.2 11.8C25.2 14.2 22.3 17.7 17.7 19.6C13.2 21.5 8.7 21.1 7.8 18.8"
        stroke={`url(#${orbitId})`}
        strokeWidth="1.6"
        strokeLinecap="round"
      />

      {/* Crisp tiny companion star dot on top right */}
      <circle cx="21.8" cy="9.9" r="1.1" fill="#FFFBEB" />

      {/* Top-left specular rim glint */}
      <path
        d="M8.1 7.9A11.2 11.2 0 0 1 15.8 4.4"
        stroke="#FFFBEB"
        strokeWidth="1.15"
        strokeLinecap="round"
        opacity="0.72"
      />
    </svg>
  );
}
