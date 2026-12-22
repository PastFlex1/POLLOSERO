import { ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';

export type PrintPaperSize = '80mm' | '58mm' | 'A4';

interface PrintPortalProps {
  paperSize?: PrintPaperSize;
  children: ReactNode;
}

/**
 * Monta únicamente el documento a imprimir dentro de `#print-root` (hermano de `#root`),
 * ocultando `#root` en `@media print` y definiendo el tamaño exacto de `@page` (`80mm`, `58mm` o `A4`).
 * Evita páginas en blanco y repeticiones de `position: fixed` al imprimir.
 */
export function PrintPortal({ paperSize = '80mm', children }: PrintPortalProps) {
  useEffect(() => {
    document.body.classList.add('has-print-root');
    return () => {
      document.body.classList.remove('has-print-root');
    };
  }, []);

  const root =
    typeof document !== 'undefined' ? document.getElementById('print-root') : null;
  if (!root) return null;

  const pageRule =
    paperSize === 'A4'
      ? '@page { size: A4 portrait; margin: 8mm; }'
      : paperSize === '58mm'
      ? '@page { size: 58mm auto; margin: 0; }'
      : '@page { size: 80mm auto; margin: 0; }';

  const sheetStyle: React.CSSProperties =
    paperSize === 'A4'
      ? {
          width: '100%',
          maxWidth: '194mm',
          margin: '0 auto',
          background: '#ffffff',
          color: '#000000',
        }
      : {
          width: paperSize === '58mm' ? '54mm' : '76mm',
          maxWidth: paperSize === '58mm' ? '54mm' : '76mm',
          margin: '0 auto',
          padding: paperSize === '58mm' ? '1.5mm' : '2mm',
          background: '#ffffff',
          color: '#000000',
          fontWeight: 700,
        };

  return createPortal(
    <>
      <style>{`@media print { ${pageRule} }`}</style>
      <div data-print-sheet={paperSize} style={sheetStyle}>
        {children}
      </div>
    </>,
    root
  );
}
