import { useRouteContext } from "@tanstack/react-router";

/**
 * Whether the caller may invite people. Nobody signs in as the sample company's people, and nobody
 * invites while acting as someone.
 */
export function useCanInvite(): boolean {
  return useRouteContext({
    from: "/_authenticated",
    select: ({ me, demoExpiresAt }) =>
      me.operations.includes("MANAGE_WORKSPACE") && !demoExpiresAt && !me.actingAs,
  });
}
