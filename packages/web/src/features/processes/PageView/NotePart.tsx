import type { ComponentRenderProps } from "@json-render/react";
import { Info } from "@phosphor-icons/react";

/** An info line: an information icon and the page's text, which changes nothing. */
export function NotePart({ element }: ComponentRenderProps<{ text: unknown }>) {
  const { text } = element.props;
  const shown = typeof text === "string" || typeof text === "number" ? String(text) : null;
  if (!shown) return null;
  return (
    <p className="flex max-w-prose items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
      <Info aria-hidden weight="fill" className="mt-0.5 size-4 shrink-0 text-emerald-600" />
      {shown}
    </p>
  );
}
