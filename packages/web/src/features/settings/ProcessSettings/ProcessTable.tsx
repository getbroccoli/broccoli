import { Link, useNavigate } from "@tanstack/react-router";

import type { ProcessFieldsFragment } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { ProcessStatusPill } from "./ProcessStatusPill";

type Props = {
  processes: readonly ProcessFieldsFragment[];
};

export function ProcessTable({ processes }: Props) {
  const navigate = useNavigate();
  if (processes.length === 0) {
    return (
      <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
        {t("settings.processes.empty")}
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[20rem] table-fixed text-sm">
        <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
          <tr className="border-b border-border">
            <th className="px-4 py-3 font-medium">{t("settings.processes.column.process")}</th>
            <th className="w-1/2 px-2 py-3 sm:w-2/5 sm:px-4 font-medium">
              {t("settings.processes.column.status")}
            </th>
          </tr>
        </thead>
        <tbody>
          {processes.map((process) => {
            const link = {
              to: "/settings/processes/$processKey",
              params: { processKey: process.key },
            } as const;
            return (
              <tr
                key={process.id}
                onClick={(event) => {
                  if (!(event.target as Element).closest("a")) void navigate(link);
                }}
                className="cursor-pointer border-b border-border last:border-0 hover:bg-muted/50"
              >
                <th scope="row" className="px-4 py-3 text-left font-semibold">
                  <Link {...link} className="min-w-0 [overflow-wrap:anywhere] hover:underline">
                    {process.name}
                  </Link>
                  <span className="block font-normal text-muted-foreground">
                    {[process.isBuiltIn && t("settings.processes.builtIn"), process.description]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </th>
                <td className="px-2 py-3 sm:px-4">
                  <ProcessStatusPill process={process} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
