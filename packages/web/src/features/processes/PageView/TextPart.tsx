import type { ComponentRenderProps } from "@json-render/react";

/** A paragraph of a page's plain text. */
export function TextPart({ element }: ComponentRenderProps<{ text: string }>) {
  return <p className="max-w-prose text-sm text-foreground/80">{element.props.text}</p>;
}
