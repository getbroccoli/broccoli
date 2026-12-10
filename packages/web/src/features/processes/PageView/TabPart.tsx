import type { ComponentRenderProps } from "@json-render/react";
import { tabSlugOf } from "@getbroccoli/web-sdk/pages";
import { TabsPanel } from "@getbroccoli/web-sdk/ui";
import { use, useMemo, useRef } from "react";

import { TabCounts, TabRows } from "./tabRows";

/** One tab's panel; it stays mounted while hidden, so its first list loads and counts the tab. */
export function TabPart({ element, children }: ComponentRenderProps<{ label: string }>) {
  const slug = tabSlugOf(element.props.label);
  const send = use(TabCounts);
  const counted = useRef<object | null>(null);
  const rows = useMemo(
    () => ({
      claim: (list: object) => void (counted.current ??= list),
      report: (list: object, count: Parameters<typeof send>[1]) => {
        if (counted.current === list) send(slug, count);
      },
    }),
    [slug, send],
  );
  return (
    <TabsPanel value={slug} keepMounted>
      <TabRows value={rows}>{children}</TabRows>
    </TabsPanel>
  );
}
