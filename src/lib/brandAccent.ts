export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface BrandAccentPreset {
  name: string;
  hex: string;
}

export interface BrandAccentPalette {
  hex: string;
  rgb: string;
  light: string;
  dark: string;
  hover: string;
  onAccent: string;
  textLight: string;
  textDark: string;
  soft: string;
  softDark: string;
  border: string;
  borderStrong: string;
  ring: string;
  glow: string;
}

export const DEFAULT_BRAND_ACCENT = '#FF2D95';
export const BRAND_ACCENT_STORAGE_KEY = 'peoplora-brand-accent';

export const BRAND_ACCENT_PRESETS: BrandAccentPreset[] = [
  { name: 'Neon Rose', hex: '#FF2D95' },
  { name: 'Cerulean', hex: '#007BA7' },
  { name: 'Royal Plum', hex: '#8B2D8A' },
  { name: 'Indigo', hex: '#4F46E5' },
  { name: 'Teal', hex: '#0D9488' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Amber Gold', hex: '#B45309' },
  { name: 'Crimson', hex: '#DC2626' },
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim());
}

export function normalizeBrandAccent(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_BRAND_ACCENT;
  const trimmed = value.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return DEFAULT_BRAND_ACCENT;
  return trimmed.toUpperCase();
}

export function hexToRgb(rawHex: string): RgbColor {
  const hex = normalizeBrandAccent(rawHex).slice(1);
  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16),
  };
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((channel) => channel.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const t = Math.max(0, Math.min(1, ratioB));
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex({
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  });
}

function srgbChannelToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function getRelativeLuminance(rawHex: string): number {
  const { r, g, b } = hexToRgb(rawHex);
  return (
    0.2126 * srgbChannelToLinear(r) +
    0.7152 * srgbChannelToLinear(g) +
    0.0722 * srgbChannelToLinear(b)
  );
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function pickReadableForeground(backgroundHex: string): '#FFFFFF' | '#100B13' {
  const contrastWhite = getContrastRatio(backgroundHex, '#FFFFFF');
  const contrastInk = getContrastRatio(backgroundHex, '#100B13');
  return contrastWhite >= contrastInk ? '#FFFFFF' : '#100B13';
}

function ensureTextContrast(
  baseHex: string,
  surfaceHex: string,
  towardHex: string,
  minRatio = 4.5
): string {
  let current = normalizeBrandAccent(baseHex);
  if (getContrastRatio(current, surfaceHex) >= minRatio) {
    return current;
  }
  for (let step = 1; step <= 14; step += 1) {
    const candidate = mixHex(baseHex, towardHex, step * 0.06);
    if (getContrastRatio(candidate, surfaceHex) >= minRatio) {
      return candidate;
    }
    current = candidate;
  }
  return current;
}

export function computeBrandAccentPalette(rawHex: unknown): BrandAccentPalette {
  const hex = normalizeBrandAccent(rawHex);
  const { r, g, b } = hexToRgb(hex);
  const rgb = `${r}, ${g}, ${b}`;

  const onAccent = pickReadableForeground(hex);
  const light = onAccent === '#FFFFFF' ? mixHex(hex, '#FFFFFF', 0.14) : mixHex(hex, '#FFFFFF', 0.18);
  const dark = mixHex(hex, '#100B13', 0.12);
  const hover = mixHex(hex, '#100B13', 0.18);

  // Guarantee accessible contrast for accent-colored text on light & dark surfaces
  const textLight = ensureTextContrast(hex, '#F6F1F3', '#1E0B16', 4.5);
  const textDark = ensureTextContrast(hex, '#1A101D', '#FFFFFF', 4.5);

  return {
    hex,
    rgb,
    light,
    dark,
    hover,
    onAccent,
    textLight,
    textDark,
    soft: `rgba(${rgb}, 0.11)`,
    softDark: `rgba(${rgb}, 0.18)`,
    border: `rgba(${rgb}, 0.28)`,
    borderStrong: `rgba(${rgb}, 0.52)`,
    ring: `rgba(${rgb}, 0.44)`,
    glow: `rgba(${rgb}, 0.40)`,
  };
}

export function applyBrandAccent(
  rawHex: unknown,
  options?: { persist?: boolean; targetEl?: HTMLElement }
): BrandAccentPalette {
  const palette = computeBrandAccentPalette(rawHex);
  const target = options?.targetEl ?? (typeof document !== 'undefined' ? document.documentElement : undefined);

  if (target) {
    const s = target.style;
    s.setProperty('--brand-accent', palette.hex);
    s.setProperty('--brand-accent-rgb', palette.rgb);
    s.setProperty('--brand-accent-light', palette.light);
    s.setProperty('--brand-accent-dark', palette.dark);
    s.setProperty('--brand-accent-hover', palette.hover);
    s.setProperty('--brand-accent-on', palette.onAccent);
    s.setProperty('--brand-accent-text-light', palette.textLight);
    s.setProperty('--brand-accent-text-dark', palette.textDark);
    s.setProperty('--brand-accent-soft', palette.soft);
    s.setProperty('--brand-accent-soft-dark', palette.softDark);
    s.setProperty('--brand-accent-border', palette.border);
    s.setProperty('--brand-accent-border-strong', palette.borderStrong);
    s.setProperty('--brand-accent-ring', palette.ring);
    s.setProperty('--brand-accent-glow', palette.glow);
  }

  if (options?.persist && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BRAND_ACCENT_STORAGE_KEY, palette.hex);
    } catch {
      // Ignore storage restrictions
    }
  }

  return palette;
}

export function readCachedBrandAccent(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(BRAND_ACCENT_STORAGE_KEY);
    return isValidHexColor(stored) ? stored.trim().toUpperCase() : null;
  } catch {
    return null;
  }
}

export function clearCachedBrandAccent(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(BRAND_ACCENT_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

export function resetBrandAccent(targetEl?: HTMLElement): BrandAccentPalette {
  clearCachedBrandAccent();
  return applyBrandAccent(DEFAULT_BRAND_ACCENT, { targetEl });
}
