import type { ComponentRenderProps } from "@json-render/react";

/** A group of a page's children under an optional heading. */
export function SectionPart({ element, children }: ComponentRenderProps<{ title?: string }>) {
  return (
    <section className="flex flex-col gap-3">
      {element.props.title && (
        <h2 className="text-base font-semibold tracking-tight">{element.props.title}</h2>
      )}
      {children}
    </section>
  );
}
