import { useQuery } from "@apollo/client/react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button, buttonVariants, cn, Skeleton } from "@broccoli/web-sdk/ui";

import { DepartmentSettingsDocument } from "@/__generated__/graphql";
import { departmentColours } from "@/features/employees";
import { t } from "@/i18n";

/** Settings › Departments: the parts of the company people belong to, and who is in each. */
export function DepartmentSettings() {
  // Counts and order are the server's, and change as people move, so they reload whenever shown.
  const { data, error, refetch } = useQuery(DepartmentSettingsDocument, {
    fetchPolicy: "cache-and-network",
  });
  const navigate = useNavigate();
  const colours = departmentColours(data?.departments ?? []);

  return (
    <section aria-labelledby="department-settings-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="department-settings-title" className="text-lg font-semibold">
            {t("settings.departments.title")}
          </h2>
          <p className="max-w-[62ch] text-sm text-muted-foreground">
            {t("settings.departments.description")}
          </p>
        </div>
        {/* cn lets the outline border win over the base transparent one, as Button does. */}
        <Link to="/settings/departments/new" className={cn(buttonVariants({ variant: "outline" }))}>
          {t("settings.departments.new")}
        </Link>
      </div>
      {data ? (
        data.departments.length === 0 ? (
          <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
            {t("settings.departments.empty")}
          </p>
        ) : (
          <>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[20rem] table-fixed text-sm">
                <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
                  <tr className="border-b border-border">
                    <th scope="col" className="w-[40%] px-4 py-3 font-medium">
                      {t("settings.departments.column.department")}
                    </th>
                    <th scope="col" className="w-24 px-4 py-3 text-right font-medium">
                      {t("settings.departments.column.people")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.departments.map((department) => (
                    <tr
                      key={department.id}
                      className="cursor-pointer border-b border-border last:border-0 hover:bg-muted/50"
                      onClick={(event) => {
                        // The name's link navigates itself, and leaves Ctrl-click to the browser.
                        if ((event.target as Element).closest("a")) return;
                        void navigate({
                          to: "/settings/departments/$departmentId",
                          params: { departmentId: department.id },
                        });
                      }}
                    >
                      <th scope="row" className="px-4 py-3 text-left font-semibold">
                        <span className="flex items-center gap-2.5">
                          <span
                            aria-hidden
                            className={cn(
                              "size-2.5 shrink-0 rounded-[3px]",
                              colours.get(department.id)?.dot,
                            )}
                          />
                          {/* The row opens the department too; the link gives keyboards and screen readers the way in. */}
                          <Link
                            to="/settings/departments/$departmentId"
                            params={{ departmentId: department.id }}
                            className="min-w-0 [overflow-wrap:anywhere] hover:underline"
                          >
                            {department.name}
                          </Link>
                        </span>
                      </th>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {department.peopleCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[13px] text-muted-foreground">
              {t("settings.departments.colourNote")}
            </p>
          </>
        )
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-destructive">{t("settings.departments.loadFailed")}</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            {t("settings.departments.retry")}
          </Button>
        </div>
      ) : (
        <Skeleton className="h-[160px] rounded-xl" />
      )}
    </section>
  );
}
