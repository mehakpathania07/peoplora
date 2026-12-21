import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils.ts';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl text-sm font-medium transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2D95] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F6F1F3] dark:focus-visible:ring-offset-[#100B13] disabled:pointer-events-none disabled:opacity-50 active:scale-[0.97] cursor-pointer',
  {
    variants: {
      variant: {
        primary:
          'bg-gradient-to-b from-[#FF3D9E] to-[#E92286] text-white hover:from-[#ff4fa7] hover:to-[#d91d7c] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_8px_20px_-10px_rgba(255,45,149,0.55)]',
        secondary:
          'bg-gradient-to-b from-[#23101e] to-[#100B13] text-white hover:from-[#33142a] hover:to-[#1a0d17] shadow-[inset_0_1px_0_rgba(242,201,216,0.2),0_8px_18px_-12px_rgba(16,11,19,0.5)] dark:from-white dark:to-[#f5e7ee] dark:text-[#100B13] dark:hover:from-[#fff5fa] dark:hover:to-[#F2C9D8]',
        outline:
          'border border-[#29101F]/14 dark:border-[#F2C9D8]/20 bg-white/70 dark:bg-[#29101F]/48 text-[#100B13] dark:text-[#F6F1F3] hover:bg-white/95 dark:hover:bg-[#361529]/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:shadow-[inset_0_1px_0_rgba(242,201,216,0.12)]',
        ghost:
          'text-[#29101F]/80 dark:text-[#F6F1F3]/80 hover:bg-[#29101F]/6 dark:hover:bg-white/10 hover:text-[#100B13] dark:hover:text-white',
        cerulean:
          'bg-gradient-to-b from-[#0b89b8] to-[#007BA7] text-white hover:from-[#1296c7] hover:to-[#006b92] shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_8px_18px_-10px_rgba(0,123,167,0.48)]',
        destructive:
          'bg-gradient-to-b from-rose-500 to-rose-600 text-white hover:from-rose-600 hover:to-rose-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]',
      },
      size: {
        sm: 'h-8.5 px-3 text-xs',
        md: 'h-10 px-4',
        lg: 'h-11 px-6 text-[15px]',
        icon: 'h-9 w-9 p-0',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';
