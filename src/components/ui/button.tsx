import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils.ts';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl text-sm font-medium transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2D95] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F6F1F3] dark:focus-visible:ring-offset-[#100B13] disabled:pointer-events-none disabled:opacity-50 active:scale-[0.97] cursor-pointer',
  {
    variants: {
      variant: {
        primary:
          'bg-[#FF2D95] text-white hover:bg-[#e02282] shadow-sm',
        secondary:
          'bg-[#100B13] text-white hover:bg-[#29101F] dark:bg-white dark:text-[#100B13] dark:hover:bg-[#F2C9D8]',
        outline:
          'border border-[#29101F]/15 dark:border-[#F2C9D8]/20 bg-white/75 dark:bg-[#29101F]/45 text-[#100B13] dark:text-[#F6F1F3] hover:bg-[#F2C9D8]/35 dark:hover:bg-[#29101F]/80',
        ghost:
          'text-[#29101F]/80 dark:text-[#F6F1F3]/80 hover:bg-[#29101F]/6 dark:hover:bg-white/8 hover:text-[#100B13] dark:hover:text-white',
        cerulean:
          'bg-[#007BA7] text-white hover:bg-[#00668b] shadow-sm',
        destructive:
          'bg-rose-600 text-white hover:bg-rose-700',
      },
      size: {
        sm: 'h-8 px-3 text-xs',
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
