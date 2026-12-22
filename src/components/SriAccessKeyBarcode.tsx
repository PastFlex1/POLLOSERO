import { useMemo } from 'react';
import { encodeCode128 } from '../utils/code128';

interface SriAccessKeyBarcodeProps {
  accessKey: string;
}

export function SriAccessKeyBarcode({ accessKey }: SriAccessKeyBarcodeProps) {
  const encoded = useMemo(() => encodeCode128(accessKey), [accessKey]);

  if (!encoded.bars.length || encoded.totalModules === 0) return null;

  return (
    <div className="space-y-1">
      <div className="bg-white border border-black rounded-md p-1.5">
        <svg
          role="img"
          aria-label={`Código de barras clave de acceso SRI ${accessKey}`}
          viewBox={`0 0 ${encoded.totalModules} 48`}
          preserveAspectRatio="none"
          className="w-full h-12 block"
          shapeRendering="crispEdges"
        >
          <rect
            x={0}
            y={0}
            width={encoded.totalModules}
            height={48}
            fill="#FFFFFF"
          />
          {encoded.bars.map((bar, idx) => (
            <rect
              key={`${bar.x}-${idx}`}
              x={bar.x}
              y={2}
              width={bar.width}
              height={44}
              fill="#000000"
            />
          ))}
        </svg>
      </div>
      <p className="text-[10px] font-mono font-bold text-center tracking-wider text-black break-all tabular-nums">
        {accessKey}
      </p>
    </div>
  );
}
