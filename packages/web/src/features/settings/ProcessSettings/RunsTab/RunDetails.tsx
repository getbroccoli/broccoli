import { useQuery } from "@apollo/client/react";
import { ArrowLeft } from "@phosphor-icons/react";
import { dayMonthYear } from "@getbroccoli/web-sdk/format";
import { Button, Skeleton, StatusPill } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { ProcessRunDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { DeadlinesDialog } from "./DeadlinesDialog";
import { RunStep } from "./RunStep";
import { aboutWords, RUN_TONES } from "./runWords";

type Props = {
  runId: string;
  onBack: () => void;
};

/** One run: where each step stands, and moving its open tasks to the record's dates now. */
export function RunDetails({ runId, onBack }: Props) {
  const [isUpdating, setIsUpdating] = useState(false);
  const { data, error } = useQuery(ProcessRunDocument, {
    variables: { id: runId },
    // Runs move on as tasks are done, which no nudge names.
    fetchPolicy: "cache-and-network",
  });
  const details = data?.processRun;
  return (
    <section className="flex flex-col gap-4">
      <Button variant="ghost" size="sm" className="-ml-2.5 self-start" onClick={onBack}>
        <ArrowLeft aria-hidden />
        {t("processRuns.back")}
      </Button>
      {error && !details && (
        <p role="alert" className="text-sm text-destructive">
          {t("processRuns.loadFailed")}
        </p>
      )}
      {!error && !details && <Skeleton className="h-[240px] rounded-xl" />}
      {details && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold">{aboutWords(details.run)}</h2>
              <StatusPill tone={RUN_TONES[details.run.status]}>
                {t(`processRuns.status.${details.run.status}`)}
              </StatusPill>
              <span className="text-sm text-muted-foreground">
                {t("processRuns.started", { day: dayMonthYear(details.run.startDay) })}
              </span>
            </div>
            {details.steps.some(({ task }) => task?.isOpen) && (
              <Button variant="outline" onClick={() => setIsUpdating(true)}>
                {t("processRuns.deadlines")}
              </Button>
            )}
          </div>
          <ol className="flex flex-col rounded-xl border border-border">
            {details.steps.map((step) => (
              <RunStep key={step.key} step={step} />
            ))}
          </ol>
        </>
      )}
      {isUpdating && <DeadlinesDialog runId={runId} onClose={() => setIsUpdating(false)} />}
    </section>
  );
}
