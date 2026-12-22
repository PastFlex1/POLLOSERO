import { useEffect, useState } from 'react';
import { Product } from '../types/pos';

interface ProductVisualProps {
  product: Product;
}

function CustomDishSvg({ product }: { product: Product }) {
  const variant = product.visualVariant;

  const paletteMap: Record<
    string,
    { bg: string; plate: string; primary: string; accent: string; detail: string }
  > = {
    quarter_chicken: {
      bg: '#F3EEE6',
      plate: '#FFFFFF',
      primary: '#B45309',
      accent: '#D97706',
      detail: '#4D7C0F',
    },
    double_combo: {
      bg: '#F2ECE4',
      plate: '#FFFFFF',
      primary: '#9A3412',
      accent: '#EA580C',
      detail: '#65A30D',
    },
    rice: {
      bg: '#F4EFE8',
      plate: '#FFFFFF',
      primary: '#DC2626',
      accent: '#F97316',
      detail: '#15803D',
    },
    beans: {
      bg: '#F3ECE6',
      plate: '#FFFFFF',
      primary: '#7C2D12',
      accent: '#B45309',
      detail: '#15803D',
    },
    grilled_onions: {
      bg: '#F1EFEA',
      plate: '#FFFFFF',
      primary: '#3F6212',
      accent: '#A16207',
      detail: '#1C1917',
    },
    horchata: {
      bg: '#F4F1EC',
      plate: '#FFFFFF',
      primary: '#D6C7B2',
      accent: '#92400E',
      detail: '#78350F',
    },
    soda: {
      bg: '#EFEFEA',
      plate: '#FFFFFF',
      primary: '#1C1917',
      accent: '#C2410C',
      detail: '#78716C',
    },
    tortillas: {
      bg: '#F5F0E6',
      plate: '#FFFFFF',
      primary: '#EAB308',
      accent: '#A16207',
      detail: '#78350F',
    },
    salsa: {
      bg: '#F4ECE8',
      plate: '#292524',
      primary: '#B91C1C',
      accent: '#EA580C',
      detail: '#F59E0B',
    },
  };

  const c = paletteMap[variant ?? 'quarter_chicken'] ?? paletteMap.quarter_chicken;

  return (
    <div
      className="w-full h-full flex items-center justify-center select-none"
      style={{ backgroundColor: c.bg }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 240 180"
        className="w-full h-full max-w-[200px] max-h-[150px]"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {variant === 'horchata' ? (
          <>
            <ellipse cx="120" cy="146" rx="44" ry="10" fill="#E5DFD5" />
            <path
              d="M88 46H152L144 138C143.5 143 139 146 134 146H106C101 146 96.5 143 96 138L88 46Z"
              fill={c.plate}
              stroke="#D6D3CD"
              strokeWidth="2"
            />
            <path
              d="M93 66H147L141 135C140.5 139 137 141 133 141H107C103 141 99.5 139 99 135L93 66Z"
              fill={c.primary}
            />
            <rect x="128" y="30" width="6" height="58" rx="3" transform="rotate(14 128 30)" fill={c.accent} />
            <circle cx="110" cy="84" r="6" fill="#FFFFFF" fillOpacity="0.65" />
            <circle cx="126" cy="96" r="5" fill="#FFFFFF" fillOpacity="0.65" />
            <circle cx="115" cy="108" r="4" fill={c.detail} fillOpacity="0.4" />
          </>
        ) : variant === 'soda' ? (
          <>
            <ellipse cx="120" cy="148" rx="40" ry="9" fill="#E2E0D8" />
            <path
              d="M106 34H134V46L144 68V136C144 142 139 146 133 146H107C101 146 96 142 96 136V68L106 46V34Z"
              fill={c.primary}
            />
            <rect x="103" y="26" width="34" height="10" rx="3" fill={c.accent} />
            <rect x="96" y="76" width="48" height="34" fill={c.accent} />
            <rect x="104" y="88" width="32" height="5" rx="2.5" fill="#FFFFFF" />
            <rect x="110" y="97" width="20" height="4" rx="2" fill="#FFFFFF" fillOpacity="0.7" />
          </>
        ) : variant === 'tortillas' ? (
          <>
            <ellipse cx="120" cy="136" rx="68" ry="18" fill="#E6DEC8" />
            <ellipse cx="120" cy="120" rx="60" ry="20" fill="#FDE68A" stroke={c.accent} strokeWidth="2" />
            <ellipse cx="120" cy="104" rx="60" ry="20" fill="#FEF3C7" stroke={c.accent} strokeWidth="2" />
            <ellipse cx="120" cy="88" rx="60" ry="20" fill="#FFFBEB" stroke={c.accent} strokeWidth="2" />
            <circle cx="102" cy="84" r="3" fill={c.detail} fillOpacity="0.35" />
            <circle cx="132" cy="92" r="4" fill={c.detail} fillOpacity="0.3" />
            <circle cx="118" cy="80" r="2.5" fill={c.detail} fillOpacity="0.3" />
            <circle cx="144" cy="85" r="2.5" fill={c.detail} fillOpacity="0.25" />
          </>
        ) : variant === 'salsa' ? (
          <>
            <ellipse cx="120" cy="142" rx="54" ry="12" fill="#E4DAD4" />
            <path d="M68 88H172L162 126C158 136 146 142 120 142C94 142 82 136 78 126L68 88Z" fill={c.plate} />
            <ellipse cx="120" cy="88" rx="52" ry="16" fill="#44403C" />
            <ellipse cx="120" cy="88" rx="44" ry="12" fill={c.primary} />
            <circle cx="105" cy="86" r="3.5" fill={c.detail} />
            <circle cx="124" cy="90" r="3" fill={c.accent} />
            <circle cx="136" cy="85" r="2.5" fill={c.detail} />
            <circle cx="115" cy="83" r="2" fill="#FDE68A" />
          </>
        ) : variant === 'grilled_onions' ? (
          <>
            <ellipse cx="120" cy="112" rx="74" ry="42" fill={c.plate} stroke="#E2DFD9" strokeWidth="2" />
            <path d="M72 126C95 112 138 92 172 78" stroke={c.primary} strokeWidth="7" strokeLinecap="round" />
            <path d="M84 136C106 122 146 104 176 92" stroke="#4D7C0F" strokeWidth="6" strokeLinecap="round" />
            <ellipse cx="78" cy="124" rx="14" ry="10" transform="rotate(-24 78 124)" fill="#F7F4EE" stroke={c.accent} strokeWidth="2" />
            <ellipse cx="92" cy="134" rx="13" ry="9" transform="rotate(-22 92 134)" fill="#F7F4EE" stroke={c.accent} strokeWidth="2" />
            <line x1="74" y1="120" x2="82" y2="128" stroke={c.detail} strokeWidth="2.5" strokeLinecap="round" />
            <line x1="88" y1="130" x2="96" y2="138" stroke={c.detail} strokeWidth="2.5" strokeLinecap="round" />
          </>
        ) : variant === 'rice' ? (
          <>
            <ellipse cx="120" cy="136" rx="64" ry="14" fill="#E6E0D6" />
            <path d="M64 92H176L164 128C159 138 144 142 120 142C96 142 81 138 76 128L64 92Z" fill={c.plate} stroke="#DFDBD2" strokeWidth="2" />
            <path d="M70 92C76 62 164 62 170 92Z" fill={c.accent} />
            <circle cx="102" cy="80" r="4" fill={c.detail} />
            <circle cx="124" cy="74" r="4" fill={c.detail} />
            <circle cx="142" cy="82" r="3.5" fill={c.detail} />
            <circle cx="114" cy="84" r="3" fill="#FDE68A" />
            <circle cx="132" cy="84" r="3" fill="#FDE68A" />
          </>
        ) : variant === 'beans' ? (
          <>
            <ellipse cx="120" cy="136" rx="64" ry="14" fill="#E6DED5" />
            <path d="M64 88H176L164 126C159 136 144 140 120 140C96 140 81 136 76 126L64 88Z" fill="#B45309" />
            <ellipse cx="120" cy="88" rx="56" ry="15" fill="#92400E" />
            <ellipse cx="120" cy="88" rx="48" ry="11" fill={c.primary} />
            <ellipse cx="102" cy="86" rx="6" ry="3.5" fill="#D97706" />
            <ellipse cx="122" cy="90" rx="6" ry="3.5" fill="#DC2626" />
            <ellipse cx="138" cy="85" rx="5.5" ry="3" fill="#D97706" />
            <circle cx="114" cy="84" r="2.8" fill={c.detail} />
            <circle cx="130" cy="88" r="2.8" fill={c.detail} />
          </>
        ) : variant === 'double_combo' ? (
          <>
            <ellipse cx="120" cy="112" rx="82" ry="48" fill={c.plate} stroke="#E4DFD7" strokeWidth="2" />
            <ellipse cx="94" cy="108" rx="34" ry="24" fill={c.primary} />
            <ellipse cx="146" cy="108" rx="34" ry="24" fill={c.accent} />
            <ellipse cx="94" cy="102" rx="22" ry="11" fill="#F59E0B" fillOpacity="0.45" />
            <ellipse cx="146" cy="102" rx="22" ry="11" fill="#FDE68A" fillOpacity="0.4" />
            <circle cx="120" cy="134" r="10" fill={c.detail} />
            <circle cx="120" cy="134" r="6" fill="#BEF264" />
          </>
        ) : (
          /* quarter_chicken and generic fallback */
          <>
            <ellipse cx="120" cy="112" rx="74" ry="44" fill={c.plate} stroke="#E4DFD7" strokeWidth="2" />
            <path
              d="M80 106C80 86 106 76 132 82C152 86 164 102 154 118C144 134 114 134 94 126C84 122 80 115 80 106Z"
              fill={c.primary}
            />
            <path
              d="M94 98C104 90 124 88 138 94"
              stroke="#FDE68A"
              strokeWidth="4"
              strokeLinecap="round"
              strokeOpacity="0.55"
            />
            <path d="M150 114L172 126" stroke="#EFE6D8" strokeWidth="8" strokeLinecap="round" />
            <circle cx="174" cy="127" r="6" fill="#EFE6D8" />
            <circle cx="88" cy="128" r="9" fill={c.detail} />
            <circle cx="88" cy="128" r="5" fill="#D9F99D" />
          </>
        )}
      </svg>
    </div>
  );
}

export function ProductVisual({ product }: ProductVisualProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [product.imageUrl]);

  if (product.imageUrl && !imgError) {
    return (
      <img
        src={product.imageUrl}
        alt={product.name}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
      />
    );
  }

  return <CustomDishSvg product={product} />;
}
