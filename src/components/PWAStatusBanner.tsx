import * as React from 'react';
import { RefreshCw, WifiOff, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { registerSW } from 'virtual:pwa-register';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { IOS_EASE } from '../lib/motion.ts';

export function PWAStatusBanner() {
  const isOnline = useOnlineStatus();
  const [needRefresh, setNeedRefresh] = React.useState(false);
  const updateSWRef = React.useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  React.useEffect(() => {
    if (!import.meta.env.PROD || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    let intervalId: number | undefined;
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        setNeedRefresh(true);
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        // Gently check for new versions once per hour while open
        intervalId = window.setInterval(() => {
          void registration.update().catch(() => undefined);
        }, 60 * 60 * 1000);
      },
    });
    updateSWRef.current = updateSW;

    return () => {
      if (intervalId !== undefined) {
        window.clearInterval(intervalId);
      }
    };
  }, []);

  const handleUpdate = async () => {
    setNeedRefresh(false);
    if (updateSWRef.current) {
      await updateSWRef.current(true);
    } else {
      window.location.reload();
    }
  };

  return (
    <AnimatePresence>
      {!isOnline && (
        <motion.div
          key="offline-banner"
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.22, ease: IOS_EASE }}
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-5 left-4 right-4 sm:right-auto z-50 flex items-center gap-2.5 rounded-2xl border border-amber-500/35 bg-[#29101F]/92 text-[#F6F1F3] px-3.5 py-2.5 text-xs shadow-xl backdrop-blur-md"
        >
          <WifiOff className="h-4 w-4 text-amber-400 shrink-0" />
          <span>You are offline. Reconnect to access live workspace records.</span>
        </motion.div>
      )}

      {isOnline && needRefresh && (
        <motion.div
          key="update-banner"
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.22, ease: IOS_EASE }}
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-5 left-4 right-4 sm:right-auto z-50 flex items-center justify-between gap-3 rounded-2xl border border-[#F2C9D8]/22 bg-[#29101F]/94 text-[#F6F1F3] px-3.5 py-2.5 text-xs shadow-xl backdrop-blur-md"
        >
          <div className="flex items-center gap-2">
            <RefreshCw className="h-3.5 w-3.5 text-[#FF2D95] shrink-0" />
            <span>A new version of PEOPLORA is ready.</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleUpdate()}
              className="rounded-lg bg-[#FF2D95] hover:bg-[#e52383] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors cursor-pointer"
            >
              Update
            </button>
            <button
              type="button"
              onClick={() => setNeedRefresh(false)}
              aria-label="Dismiss update notification"
              className="rounded-lg p-1 text-[#F2C9D8]/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
