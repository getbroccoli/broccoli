import { cn } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import { t } from "@/i18n";

type Props = {
  /** The record's title, which names the button to a screen reader. */
  title: string;
  onPick: () => void;
  children: ReactNode;
  className?: string;
};

/** The first cell of a row people pick: a button named by the record's title, showing the cell's value. */
export function PickButton({ title, onPick, children, className }: Props) {
  return (
    <button
      type="button"
      onClick={onPick}
      className={cn(
        "-mx-1 flex min-h-6 w-full min-w-0 cursor-pointer items-center rounded-md px-1 text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
    >
      <span className="sr-only">{t("processes.list.pick", { title })}</span>
      {children}
    </button>
  );
}
