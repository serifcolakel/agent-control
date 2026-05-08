import * as React from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';

import { cn } from '@/lib/utils';

export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export function TooltipContent({
  className,
  sideOffset = 8,
  ...props
}: React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        sideOffset={sideOffset}
        className={cn(
          'z-50 max-w-[320px] overflow-hidden rounded-md border border-border bg-surface-high px-2 py-1 font-mono text-[0.58rem] leading-relaxed text-on-surface shadow-[0_0_24px_hsl(187_100%_75%_/_0.12)]',
          className,
        )}
        {...props}
      />
    </TooltipPrimitive.Portal>
  );
}

export function TooltipArrow({ className, ...props }: React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Arrow>) {
  return <TooltipPrimitive.Arrow className={cn('fill-surface-high', className)} {...props} />;
}
