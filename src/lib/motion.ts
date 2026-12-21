import type { Transition } from 'framer-motion';

/**
 * Shared iOS-inspired motion curves and spring physics for PEOPLORA.
 */
export const IOS_EASE = [0.22, 1, 0.36, 1] as const;

export const IOS_SPRING: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 34,
  mass: 0.9,
};

export const IOS_GENTLE_SPRING: Transition = {
  type: 'spring',
  stiffness: 290,
  damping: 30,
  mass: 1,
};

export const IOS_PAGE_TRANSITION: Transition = {
  duration: 0.32,
  ease: IOS_EASE,
};

export const IOS_MODAL_SPRING: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.85,
};

export const IOS_SHEET_SPRING: Transition = {
  type: 'spring',
  stiffness: 360,
  damping: 36,
  mass: 0.9,
};

