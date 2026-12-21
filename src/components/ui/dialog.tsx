import * as React from 'react';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '../../lib/utils.ts';
import { IOS_MODAL_SPRING } from '../../lib/motion.ts';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}

const sizeClasses: Record<NonNullable<DialogProps['size']>, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export function Dialog({ open, onClose, title, description, size = 'md', children }: DialogProps) {
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="peoplora-dialog-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#100B13]/48 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 18 }}
            transition={IOS_MODAL_SPRING}
            className={cn(
              'relative z-10 w-full max-h-[90dvh] sm:max-h-[88vh] flex flex-col rounded-t-[28px] sm:rounded-2xl glass-surface-chrome border border-b-0 sm:border-b shadow-2xl overflow-hidden',
              sizeClasses[size]
            )}
          >
            {/* Subtle iOS sheet grabber handle on mobile */}
            <div aria-hidden="true" className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
              <span className="h-1 w-9 rounded-full bg-[#29101F]/18 dark:bg-[#F2C9D8]/24" />
            </div>
            <div className="flex items-start justify-between gap-4 px-5 sm:px-6 pt-2.5 sm:pt-4 pb-3.5 border-b border-[#29101F]/10 dark:border-[#F2C9D8]/12 shrink-0">
              <div className="min-w-0">
                <h2
                  id="peoplora-dialog-title"
                  className="font-display text-lg font-semibold text-[#100B13] dark:text-white"
                >
                  {title}
                </h2>
                {description && (
                  <p className="text-xs text-[#29101F]/65 dark:text-[#F2C9D8]/65 mt-0.5">{description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="h-9 w-9 rounded-xl inline-flex items-center justify-center shrink-0 text-[#29101F]/65 dark:text-[#F2C9D8]/70 hover:bg-[#29101F]/8 dark:hover:bg-white/10 hover:text-[#100B13] dark:hover:text-white active:scale-[0.95] transition-all cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="px-5 sm:px-6 py-4 sm:py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-y-auto flex-1 touch-scroll">
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
