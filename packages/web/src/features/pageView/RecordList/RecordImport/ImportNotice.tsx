import { Info } from "@phosphor-icons/react";
import type { ReactNode } from "react";

/** A short note in the import sheet, in the app's brand notice style. */
export function ImportNotice({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg border border-brand/30 bg-brand-soft px-3.5 py-2.5 text-[12.5px] text-brand-deep">
      <Info size={16} aria-hidden className="mt-px shrink-0" />
      {children}
    </p>
  );
}
