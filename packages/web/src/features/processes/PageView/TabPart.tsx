import type { ComponentRenderProps } from "@json-render/react";
import { tabSlugOf } from "@getbroccoli/web-sdk/pages";
import { TabsPanel } from "@getbroccoli/web-sdk/ui";
import { use, useMemo, useRef } from "react";

import { type ListCount, TabCounts, TabRows } from "./tabRows";

/** One tab's panel; it stays mounted while hidden, so its first list loads and counts the tab. */
export function TabPart({ element, children }: ComponentRenderProps<{ label: string }>) {
  const slug = tabSlugOf(element.props.label);
  const send = use(TabCounts);
  const counted = useRef<object | null>(null);
  const count = useRef<ListCount | undefined>(undefined);
  const keepVisible = useRef(false);
  const rows = useMemo(() => {
    const publish = () => {
      if (count.current) send(slug, { ...count.current, keepVisible: keepVisible.current });
    };
    return {
      claim: (list: object) => void (counted.current ??= list),
      report: (list: object, loaded: ListCount) => {
        if (counted.current !== list) return;
        count.current = loaded;
        publish();
      },
      keepVisible: () => {
        keepVisible.current = true;
        publish();
        return () => {
          keepVisible.current = false;
          publish();
        };
      },
    };
  }, [slug, send]);
  return (
    <TabsPanel value={slug} keepMounted>
      {/* A tab's parts sit apart as a page's do; the wrapper, not the panel, is flex, so a hidden tab stays hidden. */}
      <TabRows value={rows}>
        <div className="flex flex-col gap-6">{children}</div>
      </TabRows>
    </TabsPanel>
  );
}
