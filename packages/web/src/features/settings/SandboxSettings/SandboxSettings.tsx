import { useQuery } from "@apollo/client/react";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button, Skeleton } from "@broccoli/web-sdk/ui";

import { SandboxSettingsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { ApprovedBuilds } from "./ApprovedBuilds";
import { BoldPart } from "./BoldPart";
import { NewSandboxDialog } from "./NewSandboxDialog";
import { SandboxReviewRequests } from "./SandboxReviewRequests";
import { SandboxTable } from "./SandboxTable";
import { buildText, formatReleaseTime, sandboxState } from "./sandboxText";

/** How often the list reloads while a sandbox starts, or while the dialog shows the slot's state. */
const POLL_MS = 2_000;

/** Settings › Sandboxes: the release live runs, and every sandbox with its state; the owner only. */
export function SandboxSettings() {
  const [creating, setCreating] = useState(false);
  const { data, error, refetch, startPolling, stopPolling } = useQuery(SandboxSettingsDocument, {
    fetchPolicy: "cache-and-network",
  });
  const overview = data?.sandboxes;
  const liveBuild = overview?.liveBuild;
  const activeRelease = overview?.activeRelease;
  const approvedOn = activeRelease?.approval.build;
  const liveRelease =
    liveBuild &&
    buildText(t("sandboxes.release", { release: liveBuild.release }), liveBuild.packages);
  const peopleSlots = overview?.slots.filter(({ slot }) => slot !== "AGENT");
  const composedPeopleSlots = peopleSlots?.filter(({ readout }) => readout !== "SLOT_NOT_SET_UP");
  const offeredSlots = composedPeopleSlots?.length ? composedPeopleSlots : peopleSlots;
  // Runs start and runners come and go outside the page: poll while the owner watches either.
  const waiting =
    creating || Boolean(overview?.items.some(({ run }) => sandboxState(run) === "starting"));
  useEffect(() => {
    if (!waiting) return;
    startPolling(POLL_MS);
    return stopPolling;
  }, [waiting, startPolling, stopPolling]);
  const navigate = useNavigate();

  return (
    <section aria-labelledby="sandbox-settings-title" className="flex flex-col gap-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex max-w-[35rem] flex-col gap-1">
          <h2 id="sandbox-settings-title" className="text-lg font-semibold">
            {t("sandboxes.title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("sandboxes.description")}</p>
          {overview?.slots.some(({ sharedSite }) => sharedSite) && (
            <p className="text-sm text-muted-foreground">{t("sandboxes.sharedSiteNote")}</p>
          )}
          {liveRelease && (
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
          {activeRelease?.releasedAt && (
            <p className="text-sm text-muted-foreground wrap-anywhere">
              {t("sandboxes.releaseRequest.released", {
                who: activeRelease.requestedBy,
                when: formatReleaseTime(activeRelease.releasedAt),
                sandbox: activeRelease.approval.sandboxName,
              })}
            </p>
          )}
          {approvedOn && approvedOn.releaseIdentity !== liveBuild?.releaseIdentity && (
            <p className="text-sm text-muted-foreground">
              {t("sandboxes.releaseRequest.approvedOn", { release: approvedOn.release })}
            </p>
          )}
        </div>
        <Button type="button" onClick={() => setCreating(true)} disabled={!overview}>
          {t("sandboxes.new")}
        </Button>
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
      {overview && offeredSlots?.length ? (
        <NewSandboxDialog
          open={creating}
          onOpenChange={setCreating}
          release={overview.release}
          peopleSlots={offeredSlots}
          packages={overview.packages}
          onCreated={(sandboxId) => {
            setCreating(false);
            void navigate({ to: "/settings/sandboxes/$sandboxId", params: { sandboxId } });
          }}
        />
      ) : null}
    </section>
  );
}
