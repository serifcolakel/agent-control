import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground shadow-[0_0_0_1px_hsl(187_100%_75%_/_0.22)] hover:bg-primary/90 hover:shadow-[0_0_20px_hsl(187_100%_75%_/_0.24)]',
        primary: 'bg-primary text-primary-foreground shadow-[0_0_0_1px_hsl(187_100%_75%_/_0.22)] hover:bg-primary/90 hover:shadow-[0_0_20px_hsl(187_100%_75%_/_0.24)]',
        secondary: 'border border-border bg-transparent text-on-surface-muted hover:bg-surface-high hover:text-on-surface',
        ghost: 'border border-primary/25 bg-transparent text-primary hover:border-primary hover:bg-primary/10 hover:shadow-[0_0_15px_hsl(187_100%_75%_/_0.15)]',
        gold: 'bg-warning text-warning-foreground shadow-[0_0_0_1px_hsl(50_100%_52%_/_0.22)] hover:bg-warning/90 hover:shadow-[0_0_20px_hsl(50_100%_52%_/_0.2)]',
        outline: 'border border-input bg-transparent text-on-surface hover:border-primary/40 hover:bg-surface-high/60',
      },
      size: {
        default: 'h-9 px-4 py-2',
        sm: 'h-8 rounded-md px-3 text-xs',
        lg: 'h-10 rounded-md px-8',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants> & {
  asChild?: boolean;
};

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : 'button';

  return (
    <Comp
      ref={ref}
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
});
Button.displayName = 'Button';

export { Button, buttonVariants };
