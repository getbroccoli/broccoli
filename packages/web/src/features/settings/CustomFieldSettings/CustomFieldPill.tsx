import { cn } from "@getbroccoli/web-sdk/ui";

import type { ReactNode } from "react";

type Props = {
  /** Outlined for a state the field is in, such as inactive; muted for who added it; sensitive for a field only a grant reaches. */
  variant?: "muted" | "outline" | "sensitive";
  children: ReactNode;
};

/** A small label beside a field's name, such as Built-in or Inactive. */
export function CustomFieldPill({ variant = "muted", children }: Props) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        variant === "muted" && "bg-muted text-muted-foreground",
        variant === "outline" && "border border-border text-muted-foreground",
        variant === "sensitive" && "bg-destructive/10 text-destructive",
      )}
    >
      {children}
    </span>
  );
}
