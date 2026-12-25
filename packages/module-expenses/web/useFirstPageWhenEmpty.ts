import { useNavigate } from "@getbroccoli/web-sdk/router";
import { useEffect } from "react";

/**
 * Shows a list's first page in place of a later one that has no rows left, such as after its claims
 * were paid. It replaces the address, so Back doesn't return to the empty page.
 */
export function useFirstPageWhenEmpty(
  rows: readonly unknown[] | undefined,
  after: string | undefined,
): void {
  const navigate = useNavigate();
  const isEmptied = after !== undefined && rows?.length === 0;
  useEffect(() => {
    if (!isEmptied) return;
    void navigate({
      to: ".",
      search: (current: object) => ({ ...current, after: undefined }),
      replace: true,
    });
  }, [isEmptied, navigate]);
}
