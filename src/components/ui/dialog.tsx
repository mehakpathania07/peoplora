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
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="peoplora-dialog-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#100B13]/52 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={IOS_MODAL_SPRING}
            className={cn(
              'relative z-10 w-full max-h-[88vh] flex flex-col rounded-2xl bg-white/95 dark:bg-[#190f1c]/95 backdrop-blur-xl border border-[#29101F]/12 dark:border-[#F2C9D8]/16 shadow-2xl overflow-hidden',
              sizeClasses[size]
            )}
          >
            <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#29101F]/10 dark:border-[#F2C9D8]/12 shrink-0">
              <div>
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
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#29101F]/60 dark:text-[#F2C9D8]/60 hover:bg-[#29101F]/8 dark:hover:bg-white/10 hover:text-[#100B13] dark:hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="px-6 py-5 overflow-y-auto flex-1">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
