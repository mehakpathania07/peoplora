import * as React from 'react';
import { Download, PlusSquare, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { Dialog } from './ui/dialog.tsx';
import { Button } from './ui/button.tsx';
import { cn } from '../lib/utils.ts';

interface PWAInstallButtonProps {
  variant?: 'header' | 'inline' | 'settings';
  className?: string;
}

export function PWAInstallButton({ variant = 'header', className }: PWAInstallButtonProps) {
  const { isInstallable, isIOS, isInstalled, install } = usePWAInstall();
  const [iosGuideOpen, setIosGuideOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  // Never display when already installed in standalone mode or unsupported
  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      setBusy(true);
      try {
        await install();
      } finally {
        setBusy(false);
      }
      return;
    }
    if (isIOS) {
      setIosGuideOpen(true);
    }
  };

  return (
    <>
      {variant === 'settings' ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={() => void handleClick()}
          className={className}
        >
          <Download className="h-4 w-4" />
          <span>{busy ? 'Installing...' : 'Install App'}</span>
        </Button>
      ) : variant === 'inline' ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleClick()}
          className={cn(
            'inline-flex items-center gap-1.5 font-medium text-[#007BA7] dark:text-[#5cc2e6] hover:underline transition-colors cursor-pointer disabled:opacity-60',
            className
          )}
        >
          <Download className="h-3.5 w-3.5" />
          <span>{busy ? 'Installing...' : 'Install App'}</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleClick()}
          aria-label="Install PEOPLORA App"
          className={cn(
            'inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-lg text-xs font-medium bg-[#29101F] text-white hover:bg-[#3b172c] dark:bg-[var(--brand-accent)] dark:text-[var(--brand-accent-on)] dark:hover:opacity-90 shadow-xs transition-all active:scale-[0.97] cursor-pointer whitespace-nowrap disabled:opacity-60',
            className
          )}
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">{busy ? 'Installing...' : 'Install App'}</span>
        </button>
      )}

      <Dialog
        open={iosGuideOpen}
        onClose={() => setIosGuideOpen(false)}
        size="sm"
        title="Install PEOPLORA on iPhone / iPad"
        description="Add PEOPLORA to your Home Screen for quick, full-screen access."
      >
        <div className="space-y-4 text-sm text-[#29101F]/85 dark:text-[#F6F1F3]/85">
          <div className="flex items-start gap-3 rounded-xl border border-[#29101F]/10 dark:border-[#F2C9D8]/14 bg-[#F6F1F3]/70 dark:bg-[#29101F]/55 p-3.5">
            <span className="h-7 w-7 rounded-lg bg-[#007BA7]/12 dark:bg-[#007BA7]/25 flex items-center justify-center shrink-0 text-[#007BA7] dark:text-[#5cc2e6]">
              <Share className="h-4 w-4" />
            </span>
            <p className="text-xs leading-relaxed">
              <strong className="text-[#100B13] dark:text-white">Step 1:</strong> Open this page in{' '}
              <strong className="text-[#100B13] dark:text-white">Safari</strong> and tap the{' '}
              <strong className="text-[#100B13] dark:text-white">Share</strong> button in the browser toolbar.
            </p>
          </div>
          <div className="flex items-start gap-3 rounded-xl border border-[#29101F]/10 dark:border-[#F2C9D8]/14 bg-[#F6F1F3]/70 dark:bg-[#29101F]/55 p-3.5">
            <span className="h-7 w-7 rounded-lg brand-accent-soft flex items-center justify-center shrink-0 brand-accent-text">
              <PlusSquare className="h-4 w-4" />
            </span>
            <p className="text-xs leading-relaxed">
              <strong className="text-[#100B13] dark:text-white">Step 2:</strong> Scroll down and tap{' '}
              <strong className="text-[#100B13] dark:text-white">Add to Home Screen</strong>, then confirm{' '}
              <strong className="text-[#100B13] dark:text-white">Add</strong>.
            </p>
          </div>
          <div className="flex justify-end pt-1">
            <Button variant="secondary" size="sm" onClick={() => setIosGuideOpen(false)}>
              Got it
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
