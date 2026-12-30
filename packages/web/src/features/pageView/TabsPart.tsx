import { useReactiveVar } from "@apollo/client/react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import type { ComponentRenderProps } from "@json-render/react";
import { type PagePropsOf, tabSlugOf } from "@getbroccoli/web-sdk/pages";
import { Tabs, TabsList, TabsTab } from "@getbroccoli/web-sdk/ui";
import { use, useCallback, useState } from "react";

import { recordListTotalsReset } from "@/apollo";

import { countTextOf } from "./foldTitleOf";
import { openTabOf } from "@getbroccoli/web-sdk/pages";
import { PageSpec } from "./pageSpec";
import { type ListCount, nextTabCounts, TabCounts } from "./tabRows";

/** Tabs over parts of the page, or links to another page's tabs; the open tab is in the address as `?tab=`. */
export function TabsPart({ element, children }: ComponentRenderProps) {
  const spec = use(PageSpec);
  const navigate = useNavigate();
  const asked = useSearch({ strict: false, select: ({ tab }): unknown => tab });
  const [counts, setCounts] = useState<Record<string, ListCount>>({});
  const reset = useReactiveVar(recordListTotalsReset);
  const [seenReset, setSeenReset] = useState(reset);
  if (seenReset !== reset) {
    setSeenReset(reset);
    setCounts({});
  }
  const visibleCounts = seenReset === reset ? counts : {};
  const send = useCallback(
    (slug: string, count: ListCount) => setCounts((all) => nextTabCounts(all, slug, count)),
    [],
  );
  const tabs = (element.children ?? []).flatMap((key) => {
    const props = spec?.elements[key]?.props as PagePropsOf<"Tab"> | undefined;
    return props ? { ...props, slug: tabSlugOf(props.label) } : [];
  });
  const shown = tabs.filter((tab) => {
    const count = visibleCounts[tab.slug];
    return !tab.hideWhenEmpty || count?.rows !== 0 || count.keepVisible;
  });
  const ownSlugs = shown.flatMap(({ page, slug }) => (page ? [] : slug));
  const open = openTabOf(asked, ownSlugs);
  return (
    <TabCounts value={send}>
      <Tabs
        value={open}
        onValueChange={(slug: string) => {
          // A tab of another page is a link, which navigates by itself.
          if (!ownSlugs.includes(slug)) return;
          void navigate({
            to: ".",
            search: (prev: Record<string, unknown>) => ({ ...prev, tab: slug }),
            replace: true,
            // Keeps where the page was opened from, for its link back.
            state: true,
          });
        }}
      >
        <TabsList variant="underline" className="self-start">
          {shown.map(({ slug, label, count, page }) => (
            <TabsTab
              key={slug}
              value={slug}
              variant="underline"
              {...(page && {
                nativeButton: false,
                render: <Link to="/$" params={{ _splat: page.slice(1) }} search={{ tab: slug }} />,
              })}
            >
              {label}
              {count && visibleCounts[slug] && (
                <span className="ml-1 tabular-nums text-muted-foreground">
                  {countTextOf(visibleCounts[slug].rows, visibleCounts[slug].more)}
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
