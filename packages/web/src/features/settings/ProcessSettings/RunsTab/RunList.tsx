import { useQuery } from "@apollo/client/react";
import { dateTimeText } from "@getbroccoli/web-sdk/format";
import { Button, Skeleton, StatusPill } from "@getbroccoli/web-sdk/ui";

import { ProcessRunsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { aboutWords, RUN_TONES } from "./runWords";

type Props = {
  processKey: string;
  onOpen: (runId: string) => void;
};

export function RunList({ processKey, onOpen }: Props) {
  const { data, error, refetch } = useQuery(ProcessRunsDocument, {
    variables: { processKey },
    // Runs move on as tasks are done, which no nudge names.
    fetchPolicy: "cache-and-network",
  });
  if (error && !data) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="text-sm">{t("processRuns.loadFailed")}</p>
        <Button variant="outline" onClick={() => void refetch()}>
          {t("processBuilder.retry")}
        </Button>
      </div>
    );
  }
  if (!data) return <Skeleton className="h-[160px] rounded-xl" />;
  const runs = data.processRuns;
  if (runs.length === 0) {
    return (
      <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
        {t("processRuns.empty")}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[20rem] table-fixed text-sm">
          <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase">
            <tr className="border-b border-border">
              <th className="px-4 py-3 font-medium">{t("processRuns.column.about")}</th>
              <th className="px-4 py-3 font-medium">{t("processRuns.column.status")}</th>
              <th className="px-4 py-3 font-medium">{t("processRuns.column.started")}</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => (
              <tr
                key={run.id}
                onClick={() => onOpen(run.id)}
                className="cursor-pointer border-b border-border last:border-0 hover:bg-muted/50"
              >
                <th scope="row" className="px-4 py-3 text-left font-semibold">
                  <button
                    type="button"
                    className="cursor-pointer text-left [overflow-wrap:anywhere] hover:underline"
                  >
                    {aboutWords(run)}
                  </button>
                </th>
                <td className="px-4 py-3">
                  <StatusPill tone={RUN_TONES[run.status]}>
                    {t(`processRuns.status.${run.status}`)}
                  </StatusPill>
                </td>
                <td className="px-4 py-3">{dateTimeText(run.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {runs.length === LISTED_RUNS && (
        <p className="text-[13px] text-muted-foreground">{t("processRuns.newest")}</p>
      )}
    </div>
  );
}

/** The most runs the API lists. */
const LISTED_RUNS = 100;
