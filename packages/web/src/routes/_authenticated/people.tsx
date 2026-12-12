import { createFileRoute, Outlet, stripSearchParams } from "@tanstack/react-router";

import {
  DEFAULT_EMPLOYEE_LIST_SEARCH,
  EmployeeDirectory,
  peopleListSearch,
} from "@/features/employees";
import { t } from "@/i18n";
import { PageHeader } from "@/shell";

export const Route = createFileRoute("/_authenticated/people")({
  validateSearch: peopleListSearch,
  search: { middlewares: [stripSearchParams({ ...DEFAULT_EMPLOYEE_LIST_SEARCH, filter: [] })] },
  component: () => (
    <>
      <PageHeader title={t("people.title")} />
      <EmployeeDirectory />
      {/* A person's panel opens over the list. */}
      <Outlet />
    </>
  ),
});
