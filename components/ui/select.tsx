import type { ComponentProps } from "react";
import { cn } from "~/lib/utils";

/**
 * Native HTML Select component with custom chevron styling
 */
export function NativeSelect({
  className,
  children,
  style,
  ...props
}: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "border-input focus-visible:border-ring aria-invalid:border-destructive dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 rounded-surface h-8 w-full border bg-transparent pr-8 pl-2.5 text-sm leading-8 transition-colors outline-none disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      style={{
        backgroundImage: `url("data:image/svg+xml;charset=US-ASCII,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'><polyline points='6,9 12,15 18,9'></polyline></svg>")`,
        backgroundSize: "16px 16px",
        backgroundPosition: "right 8px center",
        backgroundRepeat: "no-repeat",
        appearance: "none",
        ...style
      }}
      {...props}
    >
      {children}
    </select>
  );
}
