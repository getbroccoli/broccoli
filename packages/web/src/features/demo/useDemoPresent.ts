import { useQuery } from "@apollo/client/react";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { useRouteContext } from "@tanstack/react-router";

import { DemoDataDocument } from "@/__generated__/graphql";

export function useDemoPresent() {
  const { demoExpiresAt, mode } = useRouteContext({ from: "__root__" });
  const me = useViewer();
  const { data } = useQuery(DemoDataDocument, {
    skip: !readsDemoData(mode, demoExpiresAt, me.operations),
  });
  return demoExpiresAt !== null || data?.demo.isPresent;
}

/**
 * Whether this viewer may read the demo: its query needs `MANAGE_WORKSPACE`, a sandbox's banner
 * names its own demo, and the self-hosted demo's owner is already known, so none of them asks.
 */
export function readsDemoData(
  mode: string,
  demoExpiresAt: string | null,
  operations: readonly string[],
): boolean {
  return demoExpiresAt === null && mode !== "SANDBOX" && operations.includes("MANAGE_WORKSPACE");
}
