import { useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { Dialog } from './dialog.tsx';
import { Button } from './button.tsx';
import { Input } from './input.tsx';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  recordName?: string;
  consequences?: string[];
  requireTypedText?: string;
  requireTypedLabel?: ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  requireAcknowledgment?: boolean;
  acknowledgmentLabel?: ReactNode;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  recordName,
  consequences,
  requireTypedText,
  requireTypedLabel,
  confirmLabel = 'Confirm',
  destructive = true,
  busy = false,
  requireAcknowledgment = false,
  acknowledgmentLabel = 'I understand the impact of this action.',
}: ConfirmDialogProps) {
  const [typedValue, setTypedValue] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);

  useEffect(() => {
    if (!open) {
      setTypedValue('');
      setAcknowledged(false);
    }
  }, [open]);

  const expected = requireTypedText?.trim() ?? '';
  const typedMatch =
    expected.length === 0 || typedValue.trim().toLowerCase() === expected.toLowerCase();
  const ackMatch = !requireAcknowledgment || acknowledged;
  const canConfirm = !busy && typedMatch && ackMatch;

  return (
    <Dialog open={open} onClose={onClose} size="sm" title={title} description={description}>
      <div className="space-y-4">
        {recordName && (
          <div
            className={`rounded-2xl border px-3.5 py-2.5 text-sm ${
              destructive
                ? 'border-rose-200/80 bg-rose-50/70 text-rose-900'
                : 'border-amber-200/80 bg-amber-50/70 text-amber-900'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {destructive ? (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              )}
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide opacity-75">
                  Selected record
                </p>
                <p className="mt-0.5 break-words font-semibold">{recordName}</p>
              </div>
            </div>
          </div>
        )}

        {consequences && consequences.length > 0 && (
          <ul className="space-y-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-3 text-xs text-slate-600">
            {consequences.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2 leading-relaxed">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        )}

        {expected.length > 0 && (
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              {requireTypedLabel || (
                <>
                  Type <span className="font-mono font-semibold text-slate-900">{expected}</span> to confirm
                </>
              )}
            </label>
            <Input
              value={typedValue}
              onChange={(e) => setTypedValue(e.target.value)}
              placeholder={expected}
              autoComplete="off"
              disabled={busy}
            />
          </div>
        )}

        {requireAcknowledgment && (
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2.5 text-xs text-slate-700">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[var(--brand-accent,#7b1d44)]"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
              disabled={busy}
            />
            <span className="leading-relaxed">{acknowledgmentLabel}</span>
          </label>
        )}

        <div className="flex justify-end gap-2.5 pt-1">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="button"
            variant={destructive ? 'destructive' : 'primary'}
            onClick={onConfirm}
            disabled={!canConfirm}
          >
            {busy ? 'Please wait...' : confirmLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
