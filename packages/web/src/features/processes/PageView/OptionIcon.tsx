import { createElement, useEffect, useState } from "react";

import { hasPhosphorIcon, loadPhosphorIcon, type OptionIconComponent } from "./optionIcon";

/** A choice option's Phosphor icon, or nothing when it has none or the name is not one. */
export function OptionIcon({ name }: { name?: string | null }) {
  const icon = useOptionIcon(name);
  if (!name || !hasPhosphorIcon(name)) return null;
  if (!icon) return <span aria-hidden className="inline-block size-4 shrink-0" />;
  return createElement(icon, { "aria-hidden": true, className: "size-4 shrink-0" });
}

/** The icon once its chunk has loaded; null while it loads or when the name is not one. */
function useOptionIcon(name: string | null | undefined): OptionIconComponent | null {
  const known = name && hasPhosphorIcon(name) ? name : null;
  const [icon, setIcon] = useState<OptionIconComponent | null>(null);
  useEffect(() => {
    if (!known) return;
    let cancelled = false;
    void loadPhosphorIcon(known).then((loaded) => {
      if (!cancelled) setIcon(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [known]);
  return known ? icon : null;
}
