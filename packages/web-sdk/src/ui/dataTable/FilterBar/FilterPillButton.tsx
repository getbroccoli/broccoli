import { Lightning } from "@phosphor-icons/react";
import type { ComponentProps } from "react";

import { Button } from "../../button";
import { cn } from "../../class-names";

type Props = ComponentProps<typeof Button> & { label: string };

/** The table's "Filter…" field as a pill, which opens its filter menu. */
export function FilterPillButton({ label, className, ...props }: Props) {
  return (
    <Button
      variant="outline"
      className={cn(
        "h-11 min-w-28 flex-1 justify-start gap-2 rounded-full px-3 font-normal text-muted-foreground md:h-8 md:w-[260px] md:max-w-full md:flex-none",
        className,
      )}
      {...props}
    >
      <Lightning aria-hidden />
      {label}
    </Button>
  );
}
