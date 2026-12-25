import { type Icon, Info } from "@phosphor-icons/react";
import type { ComponentProps } from "react";

import { cn } from "./class-names";

type Props = ComponentProps<"div"> & { icon?: Icon };

/** An amber box that tells the reader something to know before they go on. Its text may hold links. */
export function Notice({ icon: NoticeIcon = Info, className, children, ...props }: Props) {
  return (
    <div
      role="status"
      className={cn(
        "flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950",
        className,
      )}
      {...props}
    >
      <NoticeIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
