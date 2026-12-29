import type { ComponentRenderProps } from "@json-render/react";

/** A paragraph of a page's plain text, or of a value its state holds. */
export function TextPart({ element }: ComponentRenderProps<{ text: unknown }>) {
  const { text } = element.props;
  // A value read from state may be anything; only text and numbers show.
  const shown = typeof text === "string" || typeof text === "number" ? text : null;
  return <p className="max-w-prose text-sm text-foreground/80">{shown}</p>;
}
