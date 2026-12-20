/**
 * Generador estándar ISO/IEC 15417 Code 128 (Modo C + B compacto para claves de acceso SRI de 49 dígitos).
 * Produce barras vectoriales nítidas (11 módulos por símbolo, 13 en Stop) aptas para lectores ópticos e impresión térmica.
 */

const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

const CODE_B_SWITCH = 100;
const START_B = 104;
const START_C = 105;
const STOP_CODE = 106;

export interface Code128Encoded {
  codes: number[];
  bars: { x: number; width: number }[];
  totalModules: number;
}

export function encodeCode128(text: string): Code128Encoded {
  const clean = (text || '').trim();
  if (!clean) {
    return { codes: [], bars: [], totalModules: 0 };
  }

  const codes: number[] = [];
  let i = 0;

  const hasLeadingPair = /^\d{2}/.test(clean);
  let mode: 'B' | 'C' = hasLeadingPair ? 'C' : 'B';
  codes.push(mode === 'C' ? START_C : START_B);

  while (i < clean.length) {
    if (mode === 'C') {
      if (i + 1 < clean.length && /^\d{2}$/.test(clean.slice(i, i + 2))) {
        codes.push(Number(clean.slice(i, i + 2)));
        i += 2;
        continue;
      }
      codes.push(CODE_B_SWITCH);
      mode = 'B';
    }

    const ch = clean.charCodeAt(i);
    const val = ch >= 32 && ch <= 126 ? ch - 32 : 0;
    codes.push(val);
    i += 1;

    // Switch back to Code C if >= 4 consecutive digits remain
    if (/^\d{4}/.test(clean.slice(i))) {
      codes.push(99); // CODE_C_SWITCH in Code B
      mode = 'C';
    }
  }

  let checksum = codes[0];
  for (let pos = 1; pos < codes.length; pos++) {
    checksum += codes[pos] * pos;
  }
  codes.push(checksum % 103);
  codes.push(STOP_CODE);

  const quietZone = 10;
  let x = quietZone;
  const bars: { x: number; width: number }[] = [];

  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code];
    for (let j = 0; j < pattern.length; j++) {
      const w = Number(pattern[j]);
      if (j % 2 === 0) {
        bars.push({ x, width: w });
      }
      x += w;
    }
  }

  return {
    codes,
    bars,
    totalModules: x + quietZone,
  };
}
