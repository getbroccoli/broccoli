import { createFileRoute, Outlet } from "@tanstack/react-router";

import { DepartmentSettings } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/departments")({
  component: () => (
    <>
      <DepartmentSettings />
      {/* One department, or a new one, opens over the table. */}
      <Outlet />
    </>
  ),
});
