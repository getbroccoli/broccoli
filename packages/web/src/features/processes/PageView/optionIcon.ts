import type { ComponentType } from "react";

/** A Phosphor icon component, as a choice option draws it. */
export type OptionIconComponent = ComponentType<{ className?: string; "aria-hidden"?: boolean }>;

type IconModule = Record<string, OptionIconComponent>;

const modules = import.meta.glob<IconModule>(
  "../../../../node_modules/@phosphor-icons/react/dist/csr/*.es.js",
  { exhaustive: true },
);

const loaders = new Map<string, () => Promise<IconModule>>();
for (const [path, load] of Object.entries(modules)) {
  const file = path.slice(path.lastIndexOf("/") + 1);
  if (file.endsWith(".es.js")) loaders.set(file.slice(0, -".es.js".length), load);
}

/** Whether this Phosphor component name has a chunk to load. */
export function hasPhosphorIcon(name: string | null | undefined): boolean {
  return typeof name === "string" && loaders.has(name);
}

const loaded = new Map<string, OptionIconComponent>();

/** The named Phosphor icon, or null when the name is not one. */
export function loadPhosphorIcon(name: string): Promise<OptionIconComponent | null> {
  const cached = loaded.get(name);
  if (cached) return Promise.resolve(cached);
  const load = loaders.get(name);
  if (!load) return Promise.resolve(null);
  return load().then((module) => {
    const icon = module[name];
    if (!icon) return null;
    loaded.set(name, icon);
    return icon;
  });
}
