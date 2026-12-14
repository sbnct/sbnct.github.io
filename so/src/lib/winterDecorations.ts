import type { WinterProfileDecorations, WinterProfileFont } from '../types';

export const WINTER_UPDATE_VERSION = 'v1.4.2';
export const WINTER_DECORATIONS_LIMIT_LABEL = 'Limited: Until 10th of January';
export const WINTER_PROFILE_FONTS: readonly WinterProfileFont[] = [
  'Edu VIC WA NT Hand',
  'Bitcount Grid Double',
  'Shizuru',
  'Do Hyeon',
  'Bungee',
  'Orbitron',
  'Righteous',
  'Caveat',
];

export const DEFAULT_WINTER_PROFILE_DECORATIONS: WinterProfileDecorations = {
  santaHat: false,
  snow: false,
  snowOpacity: 35,
  font: null,
};

export function areWinterDecorationsAvailable(now = new Date()): boolean {
  return now < new Date(2027, 0, 11);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeWinterProfileDecorations(
  value: unknown
): WinterProfileDecorations {
  if (!isRecord(value)) return { ...DEFAULT_WINTER_PROFILE_DECORATIONS };

  const savedOpacity = value.snowOpacity;
  const font = WINTER_PROFILE_FONTS.find((candidate) => candidate === value.font);
  return {
    santaHat: value.santaHat === true,
    snow: value.snow === true,
    snowOpacity:
      typeof savedOpacity === 'number' && Number.isFinite(savedOpacity)
        ? Math.min(100, Math.max(0, Math.round(savedOpacity)))
        : DEFAULT_WINTER_PROFILE_DECORATIONS.snowOpacity,
    font: font || null,
  };
}
