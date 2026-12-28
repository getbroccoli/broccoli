import { useViewer } from "@getbroccoli/web-sdk/people";
import { notFound, useNavigate, useSearch } from "@getbroccoli/web-sdk/router";
import { useEffect } from "react";

import { formerManagementSearch } from "./expensesSearch";
import { canPayClaims } from "./financeAccess";

/** The address everyone's claims and expenses had before they became tabs of Expenses: opens the tab. */
export function FormerManagementPage() {
  const viewer = useViewer();
  // A direct address without Finance, Admin or Owner is not this page.
  if (!canPayClaims(viewer)) {
    throw notFound();
  }
  const search: Record<string, unknown> = useSearch({
    from: "/_authenticated/management/expenses",
  });
  const navigate = useNavigate();
  useEffect(() => {
    void navigate({ to: "/expenses", search: formerManagementSearch(search), replace: true });
  }, [navigate, search]);
  return null;
}
