import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import type { MouseEvent, ReactNode } from "react";

import type { Crumb } from "./PageHeader";

type Props = { crumb: Crumb; className: string; children: ReactNode };

/**
 * A link to a page above this one. When this page was opened from there, it goes back in history,
 * so that page's tab, filters and sort return as they were.
 */
export function CrumbLink({ crumb, className, children }: Props) {
  const { history } = useRouter();
  const openedFrom = useRouterState({ select: ({ location }) => location.state.openedFrom });
  const goBack = (event: MouseEvent) => {
    const opensNewTab = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (openedFrom !== crumb.to || opensNewTab) return;
    event.preventDefault();
    history.back();
  };
  return (
    <Link to={crumb.to} activeOptions={{ exact: true }} onClick={goBack} className={className}>
      {children}
    </Link>
  );
}
