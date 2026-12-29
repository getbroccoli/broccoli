import { cn } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

type Props = {
  caption: string;
  wide?: boolean;
  children: ReactNode;
};

/** A line's field with its caption above it in narrow layouts, where the header row is hidden; `wide` takes the phone's whole row. */
export function LineCell({ caption, wide, children }: Props) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", wide && "@max-sm:col-span-2")}>
      {/* Hidden from screen readers: the field's own label already names it with its line. */}
      <span
        aria-hidden
        className="text-[11px] tracking-wide text-muted-foreground uppercase @2xl:hidden"
      >
        {caption}
      </span>
      {children}
    </div>
  );
}
