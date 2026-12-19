import { createElement, useEffect, useState } from "react";

import {
  hasPhosphorIcon,
  iconToDraw,
  loadPhosphorIcon,
  type OptionIconComponent,
} from "./optionIcon";

type Props = { name?: string | null };

/** A choice option's Phosphor icon, or nothing when it has none or the name is not one. */
export function OptionIcon({ name }: Props) {
  const icon = useOptionIcon(name);
  if (!icon) {
    if (!name || !hasPhosphorIcon(name)) return null;
    return <span aria-hidden className="inline-block size-4 shrink-0" />;
  }
  return createElement(icon, { "aria-hidden": true, className: "size-4 shrink-0" });
}

/** The icon for this name once its chunk has loaded; never the icon loaded for another name. */
function useOptionIcon(name: string | null | undefined): OptionIconComponent | null {
  const known = name && hasPhosphorIcon(name) ? name : null;
  const [held, setHeld] = useState<{ name: string; icon: OptionIconComponent } | null>(null);
  useEffect(() => {
    if (!known) return;
    let cancelled = false;
    void loadPhosphorIcon(known).then((icon) => {
      if (!cancelled && icon) setHeld({ name: known, icon });
    });
    return () => {
      cancelled = true;
    };
  }, [known]);
  return iconToDraw(known, held);
}
