import * as React from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../hooks/useTheme.ts';

const BASE_CORD_HEIGHT = 48;
const PULL_THRESHOLD = 22;
const MAX_PULL_DISTANCE = 48;

/**
 * Minimal, viewport-fixed hanging pull-cord Light/Dark mode switch.
 * Mounted once at the app root outside scrolling/transformed containers so it
 * stays anchored at the exact same screen position while scrolling.
 * Supports mouse drag, touch drag, click/tap tug, and keyboard activation.
 */
export function ThemePullCord() {
  const { theme, toggleTheme } = useTheme();
  const prefersReducedMotion = useReducedMotion();

  const rawPullY = useMotionValue(0);
  const rawSwayX = useMotionValue(0);

  const pullY = useSpring(rawPullY, { stiffness: 460, damping: 20, mass: 0.7 });
  const swayX = useSpring(rawSwayX, { stiffness: 280, damping: 16, mass: 0.7 });

  const cordHeight = useTransform(pullY, (y) => Math.max(36, BASE_CORD_HEIGHT + y));
  const swayAngle = useTransform(swayX, [-18, 18], [9, -9]);
  const handleScale = useTransform(pullY, [0, PULL_THRESHOLD, MAX_PULL_DISTANCE], [1, 1.08, 1.12]);

  const [isDragging, setIsDragging] = React.useState(false);
  const [armed, setArmed] = React.useState(false);
  const [showHint, setShowHint] = React.useState(false);

  const dragStartRef = React.useRef<{ x: number; y: number; moved: boolean; triggered: boolean } | null>(null);
  const isDark = theme === 'dark';

  const triggerToggle = React.useCallback(() => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(10);
      }
    } catch {
      // Haptics unavailable
    }
    toggleTheme();
  }, [toggleTheme]);

  const playTapPull = React.useCallback(() => {
    if (prefersReducedMotion) {
      triggerToggle();
      return;
    }
    animate(rawPullY, 28, {
      duration: 0.12,
      ease: [0.32, 0, 0.67, 0],
      onComplete: () => {
        triggerToggle();
        rawSwayX.set(2.5);
        animate(rawPullY, 0, {
          type: 'spring',
          stiffness: 460,
          damping: 18,
          mass: 0.75,
        });
        animate(rawSwayX, 0, {
          type: 'spring',
          stiffness: 220,
          damping: 12,
        });
      },
    });
  }, [prefersReducedMotion, rawPullY, rawSwayX, triggerToggle]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = { x: e.clientX, y: e.clientY, moved: false, triggered: false };
    setIsDragging(true);
    setArmed(false);
    setShowHint(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const start = dragStartRef.current;
    if (!start) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (Math.abs(dy) > 4 || Math.abs(dx) > 4) {
      start.moved = true;
    }

    const clampedY = Math.max(-3, Math.min(MAX_PULL_DISTANCE, dy > 0 ? dy * 0.85 : dy * 0.2));
    const clampedX = Math.max(-16, Math.min(16, dx * 0.4));

    rawPullY.set(clampedY);
    rawSwayX.set(clampedX);

    const pastThreshold = clampedY >= PULL_THRESHOLD;
    setArmed(pastThreshold);

    if (pastThreshold && !start.triggered) {
      start.triggered = true;
      triggerToggle();
    }
  };

  const finishPointerDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    dragStartRef.current = null;
    setIsDragging(false);
    setArmed(false);

    if (!start.moved && !start.triggered) {
      playTapPull();
      return;
    }

    const currentSway = rawSwayX.get();
    rawPullY.set(0);
    if (!prefersReducedMotion) {
      rawSwayX.set(Math.abs(currentSway) > 1 ? -currentSway * 0.3 : 2);
      window.setTimeout(() => rawSwayX.set(0), 100);
    } else {
      rawSwayX.set(0);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      playTapPull();
    }
  };

  return (
    <div
      data-testid="theme-pull-cord"
      className="fixed top-0 right-3 sm:right-5 z-50 pointer-events-none flex flex-col items-center select-none"
      style={{ position: 'fixed', top: 'env(safe-area-inset-top, 0px)' }}
      onMouseEnter={() => setShowHint(true)}
      onMouseLeave={() => !isDragging && setShowHint(false)}
    >
      {/* Minimal ceiling mount pin */}
      <div aria-hidden="true" className="flex flex-col items-center">
        <div className="w-4 h-1.5 rounded-b-full bg-[#29101F]/75 dark:bg-[#F2C9D8]/75 shadow-xs" />
        <div className="w-1.5 h-1 rounded-b-[2px] bg-[#100B13]/80 dark:bg-white/75" />
      </div>

      {/* Delicate swinging cord + compact handle */}
      <motion.div
        style={{
          rotate: prefersReducedMotion ? 0 : swayAngle,
          transformOrigin: 'top center',
        }}
        className="flex flex-col items-center"
      >
        <motion.div
          aria-hidden="true"
          style={{ height: cordHeight }}
          className="relative w-[1.5px] rounded-full bg-gradient-to-b from-[#29101F]/75 via-[#29101F]/55 to-[#FF2D95]/70 dark:from-[#F2C9D8]/80 dark:via-[#F2C9D8]/55 dark:to-[#007BA7]/85"
        />

        <motion.button
          type="button"
          role="switch"
          aria-checked={isDark}
          aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointerDrag}
          onPointerCancel={finishPointerDrag}
          onKeyDown={handleKeyDown}
          onFocus={() => setShowHint(true)}
          onBlur={() => setShowHint(false)}
          style={{ scale: prefersReducedMotion ? 1 : handleScale, touchAction: 'none' }}
          whileHover={prefersReducedMotion ? undefined : { y: 1.5 }}
          className={[
            'pointer-events-auto relative -mt-px flex flex-col items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2D95] focus-visible:ring-offset-2 focus-visible:ring-offset-transparent',
            isDragging ? 'cursor-grabbing' : 'cursor-grab',
          ].join(' ')}
        >
          {/* Tiny collar */}
          <span
            aria-hidden="true"
            className="w-1.5 h-[3px] rounded-t-[2px] bg-[#29101F]/65 dark:bg-[#F2C9D8]/75"
          />

          {/* Compact aesthetic capsule handle */}
          <span
            className={[
              'relative w-5 h-7 rounded-full flex items-center justify-center border transition-colors duration-300',
              isDark
                ? 'bg-gradient-to-b from-[#29101F] to-[#100B13] border-[#F2C9D8]/35 text-[#F2C9D8] shadow-[0_4px_12px_rgba(255,45,149,0.22)]'
                : 'bg-gradient-to-b from-[#FFFFFF] to-[#F2C9D8]/75 border-[#29101F]/18 text-[#29101F] shadow-[0_4px_10px_rgba(41,16,31,0.14)]',
              armed ? 'ring-2 ring-[#FF2D95]/60 dark:ring-[#007BA7]/70' : '',
            ].join(' ')}
          >
            {isDark ? (
              <Moon className="h-2.5 w-2.5 text-[#F2C9D8]" />
            ) : (
              <Sun className="h-2.5 w-2.5 text-[#b01b67]" />
            )}
          </span>

          {/* Accessible larger touch/click hit area without adding visual bulk */}
          <span aria-hidden="true" className="absolute -inset-2 rounded-full" />

          {/* Minimal hover/focus tooltip */}
          <AnimatePresence>
            {showHint && (
              <motion.span
                initial={{ opacity: 0, x: 4 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 4 }}
                transition={{ duration: 0.15 }}
                className="pointer-events-none absolute right-7 top-1/2 -translate-y-1/2 whitespace-nowrap rounded-md px-2 py-0.5 text-[10px] font-medium bg-[#100B13]/90 text-white dark:bg-white/95 dark:text-[#100B13] shadow-sm"
              >
                {armed ? 'Release' : isDark ? 'Light mode' : 'Dark mode'}
              </motion.span>
            )}
          </AnimatePresence>
        </motion.button>
      </motion.div>
    </div>
  );
}
