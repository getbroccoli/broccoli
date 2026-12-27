import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/settings/processes")({
  beforeLoad: ({ context: { me } }) => {
    if (!me.operations.includes("MANAGE_WORKSPACE") || me.actingAs) {
      throw redirect({ to: "/", replace: true });
    }
  },
  component: () => <Outlet />,
});
