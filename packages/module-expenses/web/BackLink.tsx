import { useViewer } from "@getbroccoli/web-sdk/people";
import { Link, useRouterState } from "@getbroccoli/web-sdk/router";
import { CaretLeft } from "@phosphor-icons/react";
import type { MouseEvent } from "react";

import { canPayClaims } from "./financeAccess";
import { t } from "./i18n";
import { fallbackList, originOf } from "./listOrigin";

type Props = {
  kind: "expenses" | "claims";
  /** Whose expense or claim the page shows. */
  employeeId: string;
};

/**
 * The link above a page's title to the list or claim it was opened from. It goes back in history
 * there, so the tab, filters and sort return as they were.
 */
export function BackLink({ kind, employeeId }: Props) {
  const viewer = useViewer();
  const origin = originOf(useRouterState({ select: ({ location }) => location.state }));
  const claim = origin && "expensesClaim" in origin ? origin.expensesClaim : null;
  const list =
    origin && "expensesList" in origin
      ? origin.expensesList
      : fallbackList({
          kind,
          own: employeeId === viewer.employee?.id,
          canPay: canPayClaims(viewer),
        });
  const link = {
    className: "inline-flex items-center gap-1 hover:text-foreground",
    onClick: (event: MouseEvent) => {
      const newTab = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
      if (!origin || newTab) return;
      event.preventDefault();
      window.history.back();
    },
  };

  return (
    <nav
      aria-label={t("expensePage.breadcrumb")}
      className="pb-2 text-[13px] text-muted-foreground"
    >
      {claim ? (
        <Link to="/expenses/claims/$claimId" params={{ claimId: claim.id }} {...link}>
          <Label text={claim.title} />
        </Link>
      ) : (
        <Link to="/expenses" search={list === "expenses" ? {} : { tab: list }} {...link}>
          <Label text={t(`expenses.tab.${list}`)} />
        </Link>
      )}
    </nav>
  );
}

function Label({ text }: { text: string }) {
  return (
    <>
      <CaretLeft aria-hidden size={12} weight="bold" className="shrink-0" />
      <span className="wrap-anywhere">{text}</span>
    </>
  );
}
