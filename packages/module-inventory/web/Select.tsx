import type { ComponentProps } from "react";
import { CaretDown } from "@phosphor-icons/react";

/** A native select drawn like the app's other fields; muted while it shows its empty choice. */
export function Select(props: Omit<ComponentProps<"select">, "className">) {
  return (
    <span className="relative font-normal">
      <select
        {...props}
        className={`h-8 w-full appearance-none rounded-lg border border-border bg-background pr-8 pl-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 ${props.value === "" ? "text-muted-foreground" : ""}`}
      />
      <CaretDown
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </span>
  );
}
