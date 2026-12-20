import * as React from 'react';

export type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'peoplora-theme';
const THEME_EVENT = 'peoplora-theme-change';

function readCurrentTheme(): ThemeMode {
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
    return 'dark';
  }
  return 'light';
}

export function applyThemePreference(next: ThemeMode) {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.add('theme-transitioning');
    if (next === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    window.setTimeout(() => {
      document.documentElement.classList.remove('theme-transitioning');
    }, 480);
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Ignore storage access issues
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<ThemeMode>(THEME_EVENT, { detail: next }));
  }
}

export function useTheme() {
  const [theme, setThemeState] = React.useState<ThemeMode>(readCurrentTheme);

  React.useEffect(() => {
    const handleCustom = (event: Event) => {
      const custom = event as CustomEvent<ThemeMode>;
      if (custom.detail === 'light' || custom.detail === 'dark') {
        setThemeState(custom.detail);
      } else {
        setThemeState(readCurrentTheme());
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY && (event.newValue === 'light' || event.newValue === 'dark')) {
        applyThemePreference(event.newValue);
      }
    };

    window.addEventListener(THEME_EVENT, handleCustom);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(THEME_EVENT, handleCustom);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const setTheme = React.useCallback((next: ThemeMode) => {
    applyThemePreference(next);
  }, []);

  const toggleTheme = React.useCallback(() => {
    const next: ThemeMode = readCurrentTheme() === 'dark' ? 'light' : 'dark';
    applyThemePreference(next);
  }, []);

  return { theme, setTheme, toggleTheme };
}
