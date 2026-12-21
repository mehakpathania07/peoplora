import * as React from 'react';
import { Check, RotateCcw } from 'lucide-react';
import {
  BRAND_ACCENT_PRESETS,
  DEFAULT_BRAND_ACCENT,
  computeBrandAccentPalette,
  isValidHexColor,
  normalizeBrandAccent,
} from '../lib/brandAccent.ts';
import { Input, Label } from './ui/input.tsx';
import { Button } from './ui/button.tsx';

interface BrandAccentPickerProps {
  id?: string;
  value: string;
  onChange?: (nextHex: string) => void;
  readOnly?: boolean;
  showPreview?: boolean;
  showReset?: boolean;
  label?: string;
}

export function BrandAccentPicker({
  id = 'brand-accent-color',
  value,
  onChange,
  readOnly = false,
  showPreview = false,
  showReset = false,
  label = 'Brand accent color',
}: BrandAccentPickerProps) {
  const normalized = normalizeBrandAccent(value);
  const [hexDraft, setHexDraft] = React.useState(normalized);
  const [hexError, setHexError] = React.useState('');

  React.useEffect(() => {
    setHexDraft(normalized);
    setHexError('');
  }, [normalized]);

  const previewPalette = React.useMemo(() => computeBrandAccentPalette(normalized), [normalized]);

  const emitColor = (hex: string) => {
    if (readOnly || !onChange) return;
    const upper = normalizeBrandAccent(hex);
    setHexDraft(upper);
    setHexError('');
    onChange(upper);
  };

  const handleHexInput = (raw: string) => {
    if (readOnly || !onChange) return;
    setHexDraft(raw);
    const trimmed = raw.trim();
    const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
    if (isValidHexColor(withHash)) {
      setHexError('');
      onChange(withHash.toUpperCase());
    } else if (trimmed.length >= 7) {
      setHexError('Use a valid 6-digit hex code (e.g. #007BA7).');
    } else {
      setHexError('');
    }
  };

  const handleHexBlur = () => {
    if (readOnly) return;
    const trimmed = hexDraft.trim();
    const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
    if (isValidHexColor(withHash)) {
      emitColor(withHash);
    } else {
      setHexDraft(normalized);
      setHexError('');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <Label htmlFor={id}>{label}</Label>
          <div className="flex items-center gap-2">
            {readOnly ? (
              <div
                aria-label={`Current company brand accent ${normalized}`}
                className="h-10 w-12 rounded-xl border border-[#29101F]/15 dark:border-[#F2C9D8]/20 shadow-xs shrink-0"
                style={{ backgroundColor: normalized }}
              />
            ) : (
              <input
                id={id}
                type="color"
                value={normalized}
                onChange={(e) => emitColor(e.target.value)}
                aria-label={label}
                className="h-10 w-12 rounded-xl border border-[#29101F]/15 dark:border-[#F2C9D8]/20 bg-transparent cursor-pointer p-0.5 shrink-0"
              />
            )}
            <Input
              aria-label="Brand accent hex code"
              value={hexDraft}
              readOnly={readOnly}
              disabled={readOnly}
              maxLength={7}
              onChange={(e) => handleHexInput(e.target.value)}
              onBlur={handleHexBlur}
              placeholder="#FF2D95"
              className="w-28 font-mono text-xs uppercase h-10"
            />
            {showReset && !readOnly && normalized !== DEFAULT_BRAND_ACCENT && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => emitColor(DEFAULT_BRAND_ACCENT)}
                className="text-xs h-10"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </Button>
            )}
          </div>
          {hexError && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{hexError}</p>
          )}
        </div>

        {!readOnly && (
          <div className="space-y-1.5">
            <span className="block text-[11px] font-medium text-[#29101F]/65 dark:text-[#F2C9D8]/65">
              Quick presets
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {BRAND_ACCENT_PRESETS.map((preset) => {
                const selected = normalized === preset.hex;
                const checkColor = computeBrandAccentPalette(preset.hex).onAccent;
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => emitColor(preset.hex)}
                    title={`${preset.name} (${preset.hex})`}
                    aria-label={`Select ${preset.name} brand accent`}
                    aria-pressed={selected}
                    className={`h-7 w-7 rounded-full inline-flex items-center justify-center transition-transform cursor-pointer hover:scale-110 active:scale-95 border ${
                      selected
                        ? 'ring-2 ring-offset-2 ring-offset-[#F6F1F3] dark:ring-offset-[#100B13] border-white/60 scale-105'
                        : 'border-black/15 dark:border-white/20'
                    }`}
                    style={{
                      backgroundColor: preset.hex,
                      ...(selected ? { outlineColor: preset.hex, boxShadow: `0 0 0 2px ${preset.hex}44` } : {}),
                    }}
                  >
                    {selected && <Check className="h-3.5 w-3.5" style={{ color: checkColor }} />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {showPreview && (
        <div className="rounded-xl border border-[#29101F]/10 dark:border-[#F2C9D8]/12 bg-[#F6F1F3]/65 dark:bg-[#29101F]/40 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#29101F]/65 dark:text-[#F2C9D8]/65">
            <span className="font-medium">Live workspace preview</span>
            <span className="font-mono">{normalized}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span
              className="inline-flex items-center justify-center rounded-lg px-3 py-1.5 text-xs font-medium shadow-xs"
              style={{
                background: `linear-gradient(180deg, ${previewPalette.light}, ${previewPalette.dark})`,
                color: previewPalette.onAccent,
              }}
            >
              Primary Button
            </span>
            <span
              className="inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-medium border"
              style={{
                backgroundColor: previewPalette.soft,
                borderColor: previewPalette.border,
                color: previewPalette.hex,
              }}
            >
              <span className="brand-accent-text">Active Filter</span>
            </span>
            <div className="flex-1 min-w-[100px] h-1.5 rounded-full bg-[#29101F]/10 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full w-3/4 rounded-full"
                style={{
                  background: `linear-gradient(90deg, ${previewPalette.hex}, #007BA7)`,
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
