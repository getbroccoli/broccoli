import type { ComponentRenderProps } from "@json-render/react";

import { PageHeader } from "@/shell";

/** A page's frame: its title as the page heading, then its children. */
export function PagePart({ element, children }: ComponentRenderProps<{ title: string }>) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={element.props.title} />
      {children}
    </div>
  );
}
