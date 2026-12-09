import { ParserPreset, WeighingSettings } from '../types/weighbridge';

export interface ParsedScaleFrame {
  valid: boolean;
  weightKg: number | null;
  isStable: boolean;
  rawFrame: string;
  error?: string;
}

export const PARSER_PRESET_INFO: Record<
  ParserPreset,
  { label: string; sample: string; regex: string; stableToken: string; unstableToken: string }
> = {
  GENERIC_ST: {
    label: 'Standar Industri (ST/US, GS/NT)',
    sample: 'ST,GS,+0035500 kg',
    regex: '(ST|US)[,\\s]+(?:GS|NT)[,\\s]+([+-]?\\d+(?:\\.\\d+)?)\\s*(?:kg|KG)?',
    stableToken: 'ST',
    unstableToken: 'US',
  },
  TOLEDO: {
    label: 'Mettler Toledo (IND / Continuous)',
    sample: 'S  35500 kg',
    regex: '([SMU])\\s+([+-]?\\d+(?:\\.\\d+)?)\\s*(?:kg|KG)?',
    stableToken: 'S',
    unstableToken: 'M',
  },
  AVERY: {
    label: 'Avery Weigh-Tronix',
    sample: 'G   35500 kg ST',
    regex: '(?:G|N)\\s+([+-]?\\d+(?:\\.\\d+)?)\\s*(?:kg|KG)?\\s*(ST|MO|US)?',
    stableToken: 'ST',
    unstableToken: 'MO',
  },
  CAS: {
    label: 'CAS CI-200A / NT-501A',
    sample: 'ST,NT,+ 35500kg',
    regex: '(ST|US),(?:GS|NT),\\s*([+-]?\\s*\\d+(?:\\.\\d+)?)\\s*(?:kg|KG)?',
    stableToken: 'ST',
    unstableToken: 'US',
  },
  CUSTOM: {
    label: 'Kustom Regex',
    sample: 'ST,GS,+0035500 kg',
    regex: '(ST|US)[,\\s]+(?:GS|NT)[,\\s]+([+-]?\\d+(?:\\.\\d+)?)\\s*(?:kg|KG)?',
    stableToken: 'ST',
    unstableToken: 'US',
  },
};

/**
 * Parses a raw RS-232 serial string from a digital weighbridge indicator.
 * Rejects malformed frames, negative values, out-of-range weights, or unstable frames.
 */
export function parseSerialFrame(
  rawInput: string,
  settings: Pick<
    WeighingSettings,
    'parserPreset' | 'parserRegex' | 'stableToken' | 'unstableToken' | 'minValidWeightKg' | 'maxValidWeightKg'
  >
): ParsedScaleFrame {
  const rawFrame = rawInput.replace(/[\r\n]+/g, '').trim();
  if (!rawFrame) {
    return { valid: false, weightKg: null, isStable: false, rawFrame, error: 'Frame serial kosong.' };
  }

  const presetInfo = PARSER_PRESET_INFO[settings.parserPreset] || PARSER_PRESET_INFO.GENERIC_ST;
  const patternStr = settings.parserPreset === 'CUSTOM' && settings.parserRegex ? settings.parserRegex : presetInfo.regex;
  const stableToken = (settings.parserPreset === 'CUSTOM' ? settings.stableToken : presetInfo.stableToken) || 'ST';
  const unstableToken = (settings.parserPreset === 'CUSTOM' ? settings.unstableToken : presetInfo.unstableToken) || 'US';

  try {
    const regex = new RegExp(patternStr, 'i');
    const match = rawFrame.match(regex);
    if (!match) {
      return {
        valid: false,
        weightKg: null,
        isStable: false,
        rawFrame,
        error: 'Format data tidak cocok dengan parser indikator aktif.',
      };
    }

    // Locate numeric capture group
    let numericStr: string | null = null;
    for (let i = 1; i < match.length; i++) {
      const candidate = (match[i] || '').replace(/\s+/g, '');
      if (/^[+-]?\d+(?:\.\d+)?$/.test(candidate)) {
        numericStr = candidate;
        break;
      }
    }

    if (!numericStr) {
      return {
        valid: false,
        weightKg: null,
        isStable: false,
        rawFrame,
        error: 'Nilai berat numerik tidak ditemukan pada frame.',
      };
    }

    const numericVal = Number(numericStr);
    if (!Number.isFinite(numericVal) || numericVal < 0) {
      return {
        valid: false,
        weightKg: null,
        isStable: false,
        rawFrame,
        error: 'Nilai berat negatif atau tidak valid ditolak.',
      };
    }

    // Store exact rounded integer KG to prevent IEEE-754 floating-point drift
    const weightKg = Math.round(numericVal);
    const maxKg = settings.maxValidWeightKg || 120000;
    if (weightKg > maxKg) {
      return {
        valid: false,
        weightKg: null,
        isStable: false,
        rawFrame,
        error: `Berat (${weightKg} KG) melebihi kapasitas maksimal (${maxKg} KG).`,
      };
    }

    const upperRaw = rawFrame.toUpperCase();
    const upperStable = stableToken.toUpperCase();
    const upperUnstable = unstableToken.toUpperCase();

    // Never declare STABLE unless the indicator frame explicitly confirms the stable token
    // and does NOT contain the unstable token.
    const hasUnstable = upperUnstable.length > 0 && upperRaw.includes(upperUnstable);
    const hasStable = upperStable.length > 0 && upperRaw.includes(upperStable);
    const isStable = hasStable && !hasUnstable;

    return {
      valid: true,
      weightKg,
      isStable,
      rawFrame,
    };
  } catch {
    return {
      valid: false,
      weightKg: null,
      isStable: false,
      rawFrame,
      error: 'Regex parser tidak valid. Periksa Pengaturan Timbangan.',
    };
  }
}
