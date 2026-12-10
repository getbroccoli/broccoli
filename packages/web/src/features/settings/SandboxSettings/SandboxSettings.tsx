import { useQuery } from "@apollo/client/react";
import { useEffect } from "react";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";

import { SandboxSettingsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { ApprovedBuilds } from "./ApprovedBuilds";
import { BoldPart } from "./BoldPart";
import { SandboxReviewRequests } from "./SandboxReviewRequests";
import { SandboxTable } from "./SandboxTable";
import { buildText, sandboxState } from "./sandboxText";

/** How often the list reloads while a sandbox starts. */
const POLL_MS = 2_000;

/** Settings › Sandboxes: the release live runs, and every sandbox with its state; the owner only. */
export function SandboxSettings() {
  const { data, error, refetch, startPolling, stopPolling } = useQuery(SandboxSettingsDocument, {
    fetchPolicy: "cache-and-network",
  });
  const overview = data?.sandboxes;
  const liveBuild = overview?.liveBuild;
  const activeRelease = overview?.activeRelease;
  const liveRelease =
    liveBuild &&
    buildText(t("sandboxes.release", { release: liveBuild.release }), liveBuild.packages);
  // Runs start and runners come and go outside the page: poll while the owner watches one.
  const waiting = Boolean(overview?.items.some(({ run }) => sandboxState(run) === "starting"));
  useEffect(() => {
    if (!waiting) return;
    startPolling(POLL_MS);
    return stopPolling;
  }, [waiting, startPolling, stopPolling]);

  return (
    <section aria-labelledby="sandbox-settings-title" className="flex flex-col gap-8">
      <div className="flex max-w-[35rem] flex-col gap-1">
        <h2 id="sandbox-settings-title" className="text-lg font-semibold">
          {t("sandboxes.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("sandboxes.description")}</p>
        {overview?.slots.some(({ sharedSite }) => sharedSite) && (
          <p className="text-sm text-muted-foreground">{t("sandboxes.sharedSiteNote")}</p>
        )}
        {liveRelease && !activeRelease && (
          <p className="mt-1 text-sm">
            <BoldPart
              text={
                liveBuild?.packages.length
                  ? t("sandboxes.liveRunsBuild", { build: liveRelease })
                  : t("sandboxes.liveRuns", { release: liveRelease })
              }
              bold={liveRelease}
            />
          </p>
        )}
      </div>
      <SandboxReviewRequests />
      <ApprovedBuilds />
      {overview ? (
        <SandboxTable overview={overview} />
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-destructive">{t("sandboxes.loadFailed")}</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            {t("sandboxes.retry")}
          </Button>
        </div>
      ) : (
        <Skeleton className="h-[160px] rounded-xl" />
      )}
    </section>
  );
}
