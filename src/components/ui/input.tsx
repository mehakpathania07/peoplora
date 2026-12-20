import * as React from 'react';
import { cn } from '../../lib/utils.ts';

const baseFieldClass =
  'w-full rounded-lg border border-[#29101F]/15 dark:border-[#F2C9D8]/18 bg-white dark:bg-[#1a101d] px-3 py-2 text-sm text-[#100B13] dark:text-[#F6F1F3] placeholder:text-[#29101F]/45 dark:placeholder:text-[#F2C9D8]/40 transition-colors focus:outline-none focus:ring-2 focus:ring-[#FF2D95]/60 focus:border-[#FF2D95] disabled:opacity-50 disabled:cursor-not-allowed';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input ref={ref} className={cn(baseFieldClass, 'h-10', className)} {...props} />
  )
);
Input.displayName = 'Input';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select ref={ref} className={cn(baseFieldClass, 'h-10 cursor-pointer', className)} {...props}>
      {children}
    </select>
  )
);
Select.displayName = 'Select';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea ref={ref} className={cn(baseFieldClass, 'min-h-[88px] resize-y', className)} {...props} />
  )
);
Textarea.displayName = 'Textarea';

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn('block text-xs font-medium text-[#29101F]/80 dark:text-[#F2C9D8]/85 mb-1.5', className)}
      {...props}
    />
  );
}
