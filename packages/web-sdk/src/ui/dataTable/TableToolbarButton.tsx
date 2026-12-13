import type { ComponentProps, ReactNode } from "react";

import { Button } from "../button";

type Props = ComponentProps<typeof Button> & { icon: ReactNode; label: string };

/** A ghost toolbar button whose label hides under 900px, leaving its icon and accessible name. */
export function TableToolbarButton({ icon, label, children, ...props }: Props) {
  return (
    <Button variant="ghost" size="sm" aria-label={label} className="h-8" {...props}>
      {icon}
      <span className="max-[900px]:hidden">{children ?? label}</span>
    </Button>
  );
}
