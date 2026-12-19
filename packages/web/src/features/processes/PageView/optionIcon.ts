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

/**
 * The icon already loaded for this name. A held icon is used only when it is this name,
 * so a new label never keeps the previous icon.
 */
export function iconToDraw(
  name: string | null | undefined,
  held: { name: string; icon: OptionIconComponent } | null,
): OptionIconComponent | null {
  if (typeof name !== "string" || !hasPhosphorIcon(name)) return null;
  return loaded.get(name) ?? (held?.name === name ? held.icon : null);
}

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
