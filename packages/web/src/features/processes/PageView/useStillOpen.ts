import { useEffect, useRef } from "react";

import type { ResolvedListView } from "./personalListViews";

type OpenView = { listId: string; openTab: ResolvedListView | undefined };

/** Reads the page as it is now, or null once the view this rendering shows is no longer open. */
export function useStillOpen<Page extends OpenView>(page: Page): () => Page | null {
  const latest = useRef<Page | null>(null);
  useEffect(() => {
    latest.current = page;
    return () => {
      latest.current = null;
    };
  });
  return () => {
    const now = latest.current;
    return now?.listId === page.listId && now.openTab?.slug === page.openTab?.slug ? now : null;
  };
}
