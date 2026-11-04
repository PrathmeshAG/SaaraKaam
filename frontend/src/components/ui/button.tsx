import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { busyCount, onBusyChange } from "@/lib/busy";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow hover:bg-primary/90",
        destructive: "bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90",
        outline:
          "border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground",
        secondary: "bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 rounded-md px-3 text-xs",
        lg: "h-10 rounded-md px-8",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Shows a spinner, disables the button and ignores clicks, so one tap can never be sent twice. */
  loading?: boolean | undefined;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant, size, asChild = false, loading = false, children, disabled, ...props },
    ref,
  ) => {
    const Comp = asChild ? Slot : "button";
    const [pending, setPending] = React.useState(false);
    const alive = React.useRef(true);
    React.useEffect(() => {
      alive.current = true;
      return () => {
        alive.current = false;
      };
    }, []);
    const { onClick, ...rest } = props;
    // Any click that starts a server request (or returns a promise) shows the spinner until it finishes.
    const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
      if (!onClick) return;
      const before = busyCount();
      const result = onClick(event) as unknown;
      const started = busyCount() > before;
      const isPromise = Boolean(result) && typeof (result as Promise<unknown>).then === "function";
      if (!started && !isPromise) return;
      setPending(true);
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        off();
        window.clearTimeout(cap);
        if (alive.current) setPending(false);
      };
      const off = started ? onBusyChange(() => busyCount() <= before && finish()) : () => {};
      const cap = window.setTimeout(finish, 20000);
      if (isPromise) void (result as Promise<unknown>).then(finish, finish);
    };
    if (asChild)
      return (
        <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props}>
          {children}
        </Comp>
      );
    return (
      <Comp
        className={cn(
          buttonVariants({ variant, size, className }),
          (loading || pending) && "is-loading",
        )}
        ref={ref}
        disabled={disabled || loading || pending}
        aria-busy={loading || pending || undefined}
        {...rest}
        onClick={onClick ? handleClick : undefined}
      >
        {(loading || pending) && <span className="btn-spinner" aria-hidden="true" />}
        {children}
      </Comp>
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
