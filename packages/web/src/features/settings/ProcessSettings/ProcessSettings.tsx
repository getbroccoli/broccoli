import { useQuery } from "@apollo/client/react";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { ProcessSettingsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { NewProcessDialog } from "./NewProcessDialog";
import { ProcessTable } from "./ProcessTable";

/** Settings → Processes: every process, and starting a new one from an empty draft. */
export function ProcessSettings() {
  const [isCreating, setIsCreating] = useState(false);
  const navigate = useNavigate();
  const { data, error, refetch } = useQuery(ProcessSettingsDocument, {
    // Another administrator's changes send no nudge, so the list reloads whenever shown.
    fetchPolicy: "cache-and-network",
  });
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-muted-foreground">{t("settings.processes.description")}</p>
        <Button onClick={() => setIsCreating(true)}>{t("settings.processes.new")}</Button>
      </div>
      {data && <ProcessTable processes={data.processes} />}
      {!data && error && (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm">{t("settings.processes.loadFailed")}</p>
          <Button variant="outline" onClick={() => void refetch()}>
            {t("settings.processes.retry")}
          </Button>
        </div>
      )}
      {!data && !error && <Skeleton className="h-[160px] rounded-xl" />}
      {isCreating && (
        <NewProcessDialog
          onCreated={(processKey) =>
            void navigate({ to: "/settings/processes/$processKey", params: { processKey } })
          }
          onClose={() => setIsCreating(false)}
        />
      )}
    </section>
  );
}
