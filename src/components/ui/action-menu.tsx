import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { MoreVertical } from 'lucide-react';
import { cn } from '../../lib/utils.ts';

export interface ActionMenuItem {
  id: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
  variant?: 'default' | 'warning' | 'danger' | 'accent';
  disabled?: boolean;
  dividerBefore?: boolean;
}

interface ActionMenuProps {
  items: ActionMenuItem[];
  label?: string;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  className?: string;
}

interface MenuCoords {
  top: number;
  left: number;
  placement: 'bottom' | 'top';
}

export function ActionMenu({
  items,
  label = 'Open actions menu',
  align = 'right',
  size = 'md',
  className,
}: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords>({ top: 0, left: 0, placement: 'bottom' });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const visibleItems = items.filter(Boolean);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const menuWidth = 208;
    const estimatedHeight = Math.min(visibleItems.length * 42 + 16, 320);
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const placement: 'bottom' | 'top' =
      spaceBelow < estimatedHeight && spaceAbove > spaceBelow ? 'top' : 'bottom';

    let left = align === 'right' ? rect.right - menuWidth : rect.left;
    const maxLeft = window.innerWidth - menuWidth - 12;
    if (left > maxLeft) left = maxLeft;
    if (left < 12) left = 12;

    const top =
      placement === 'bottom'
        ? Math.min(rect.bottom + 6, window.innerHeight - 16)
        : Math.max(rect.top - 6, 16);

    setCoords({ top, left, placement });
  }, [align, visibleItems.length]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleViewportChange = () => {
      updatePosition();
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [open, updatePosition]);

  if (visibleItems.length === 0) return null;

  const variantClasses: Record<NonNullable<ActionMenuItem['variant']>, string> = {
    default:
      'text-slate-700 hover:bg-[var(--brand-accent-soft,rgba(123,29,68,0.08))] hover:text-[var(--brand-accent-text,#7b1d44)]',
    accent:
      'text-[var(--brand-accent-text,#7b1d44)] hover:bg-[var(--brand-accent-soft,rgba(123,29,68,0.1))]',
    warning: 'text-amber-700 hover:bg-amber-50/90 hover:text-amber-800',
    danger: 'text-rose-600 hover:bg-rose-50/90 hover:text-rose-700',
  };

  const menuContent = (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={menuRef}
          role="menu"
          aria-label={label}
          initial={{ opacity: 0, scale: 0.96, y: coords.placement === 'bottom' ? -4 : 4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: coords.placement === 'bottom' ? -4 : 4 }}
          transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
          style={{
            position: 'fixed',
            top: coords.top,
            left: coords.left,
            width: 208,
            transform: coords.placement === 'top' ? 'translateY(-100%)' : undefined,
            zIndex: 80,
          }}
          className="rounded-2xl border border-white/80 bg-white/95 p-1.5 shadow-[0_18px_48px_-14px_rgba(34,15,28,0.28)] backdrop-blur-xl ring-1 ring-slate-900/5"
        >
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const variant = item.variant ?? 'default';
            return (
              <React.Fragment key={item.id}>
                {item.dividerBefore && <div className="my-1 border-t border-slate-200/70" />}
                <button
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (item.disabled) return;
                    setOpen(false);
                    item.onSelect();
                  }}
                  className={cn(
                    'flex w-full min-h-[40px] sm:min-h-[36px] items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors',
                    'focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-accent-ring,rgba(123,29,68,0.3))]',
                    item.disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer',
                    variantClasses[variant]
                  )}
                >
                  {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
                  <span className="truncate">{item.label}</span>
                </button>
              </React.Fragment>
            );
          })}
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div className={cn('inline-flex', className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={cn(
          'inline-flex items-center justify-center rounded-xl border border-transparent text-slate-500 transition-all',
          'hover:border-slate-200/80 hover:bg-white/90 hover:text-[var(--brand-accent-text,#7b1d44)] hover:shadow-xs',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-accent-ring,rgba(123,29,68,0.3))]',
          open && 'border-[var(--brand-accent-border,rgba(123,29,68,0.25))] bg-[var(--brand-accent-soft,rgba(123,29,68,0.08))] text-[var(--brand-accent-text,#7b1d44)]',
          size === 'sm' ? 'h-8 w-8' : 'h-9 w-9 sm:h-8 sm:w-8'
        )}
      >
        <MoreVertical className="h-4 w-4" />
      </button>
      {typeof document !== 'undefined' ? createPortal(menuContent, document.body) : null}
    </div>
  );
}
