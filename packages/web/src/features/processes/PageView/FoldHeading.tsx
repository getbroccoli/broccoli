import { CaretRight } from "@phosphor-icons/react";
import { Button, cn } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

/** A folded list's title, which opens and closes it, with the list's actions beside it. */
export function FoldHeading({
  title,
  open,
  toggle,
  actions,
}: {
  title: string;
  open: boolean;
  toggle: () => void;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Button
        variant="ghost"
        aria-expanded={open}
        onClick={toggle}
        className="h-auto min-h-11 w-full justify-start text-left whitespace-normal md:min-h-8 md:w-fit"
      >
        <CaretRight className={cn("transition-transform", open && "rotate-90")} aria-hidden />
        {title}
      </Button>
      {actions && <div className="flex flex-wrap justify-end gap-2 empty:hidden">{actions}</div>}
    </div>
  );
}
