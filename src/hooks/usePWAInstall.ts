import * as React from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

// Keep the captured prompt at module scope so switching routes or remounting
// buttons (e.g. AuthPage -> AppShell) never loses the native browser prompt.
let sharedDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<(event: BeforeInstallPromptEvent | null) => void>();

function notifyPromptListeners() {
  for (const listener of promptListeners) {
    listener(sharedDeferredPrompt);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    sharedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyPromptListeners();
  });

  window.addEventListener('appinstalled', () => {
    sharedDeferredPrompt = null;
    notifyPromptListeners();
  });
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function detectIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  const isClassicIOS = /iPhone|iPad|iPod/i.test(ua);
  // iPadOS 13+ reports itself as Macintosh with touch points
  const isModernIPad =
    /Macintosh/i.test(ua) &&
    typeof window.navigator.maxTouchPoints === 'number' &&
    window.navigator.maxTouchPoints > 1;
  return isClassicIOS || isModernIPad;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = React.useState<BeforeInstallPromptEvent | null>(
    () => sharedDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = React.useState<boolean>(() => detectStandalone());
  const [isIOS] = React.useState<boolean>(() => detectIOS());

  React.useEffect(() => {
    const onPromptChange = (evt: BeforeInstallPromptEvent | null) => {
      setDeferredPrompt(evt);
    };
    promptListeners.add(onPromptChange);

    const media = window.matchMedia?.('(display-mode: standalone)');
    const onDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalled(true);
        sharedDeferredPrompt = null;
        notifyPromptListeners();
      }
    };
    const onInstalled = () => {
      setIsInstalled(true);
      sharedDeferredPrompt = null;
      notifyPromptListeners();
    };

    media?.addEventListener?.('change', onDisplayModeChange);
    window.addEventListener('appinstalled', onInstalled);

    return () => {
      promptListeners.delete(onPromptChange);
      media?.removeEventListener?.('change', onDisplayModeChange);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = React.useCallback(async (): Promise<boolean> => {
    const evt = sharedDeferredPrompt || deferredPrompt;
    if (!evt) return false;
    try {
      await evt.prompt();
      const { outcome } = await evt.userChoice;
      sharedDeferredPrompt = null;
      notifyPromptListeners();
      if (outcome === 'accepted') {
        setIsInstalled(true);
        return true;
      }
    } catch {
      sharedDeferredPrompt = null;
      notifyPromptListeners();
    }
    return false;
  }, [deferredPrompt]);

  const canInstall = !isInstalled && (Boolean(deferredPrompt) || isIOS);

  return {
    isInstallable: !isInstalled && Boolean(deferredPrompt),
    isIOS: !isInstalled && isIOS,
    isInstalled,
    canInstall,
    install,
  };
}
