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
        "h-8 w-[260px] max-w-full justify-start gap-2 rounded-full px-3 font-normal text-muted-foreground",
        className,
      )}
      {...props}
    >
      <Lightning weight="fill" className="text-primary" aria-hidden />
      {label}
    </Button>
  );
}
