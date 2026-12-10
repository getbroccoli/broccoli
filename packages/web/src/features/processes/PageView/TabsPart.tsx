import { useNavigate, useSearch } from "@tanstack/react-router";
import type { ComponentRenderProps } from "@json-render/react";
import { tabSlugOf } from "@getbroccoli/web-sdk/pages";
import { Tabs, TabsList, TabsTab } from "@getbroccoli/web-sdk/ui";
import { use, useCallback, useState } from "react";

import { countTextOf } from "./foldTitleOf";
import { openTabOf } from "./openTabOf";
import { PageSpec } from "./pageSpec";
import { type ListCount, nextTabCounts, TabCounts } from "./tabRows";

/** Tabs over parts of the page; the open tab is in the address as `?tab=`. */
export function TabsPart({ element, children }: ComponentRenderProps) {
  const spec = use(PageSpec);
  const navigate = useNavigate();
  const asked = useSearch({ strict: false, select: ({ tab }): unknown => tab });
  const [counts, setCounts] = useState<Record<string, ListCount>>({});
  const send = useCallback(
    (slug: string, count: ListCount) => setCounts((all) => nextTabCounts(all, slug, count)),
    [],
  );
  const tabs = (element.children ?? []).flatMap((key) => {
    const props = spec?.elements[key]?.props as
      { label: string; count?: boolean; hideWhenEmpty?: boolean } | undefined;
    return props ? { ...props, slug: tabSlugOf(props.label) } : [];
  });
  const shown = tabs.filter((tab) => !(tab.hideWhenEmpty && counts[tab.slug]?.rows === 0));
  const open = openTabOf(
    asked,
    shown.map(({ slug }) => slug),
  );
  return (
    <TabCounts value={send}>
      <Tabs
        value={open}
        onValueChange={(slug: string) =>
          void navigate({
            to: ".",
            search: (prev: Record<string, unknown>) => ({ ...prev, tab: slug }),
            replace: true,
          })
        }
      >
        <TabsList variant="segmented" className="self-start">
          {shown.map(({ slug, label, count }) => (
            <TabsTab key={slug} value={slug} variant="segmented">
              {label}
              {count && counts[slug] && (
                <span className="ml-1 tabular-nums text-muted-foreground">
                  {countTextOf(counts[slug].rows, counts[slug].more)}
                </span>
              )}
            </TabsTab>
          ))}
        </TabsList>
        {children}
      </Tabs>
    </TabCounts>
  );
}
