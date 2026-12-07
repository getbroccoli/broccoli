import { useQuery } from "@apollo/client/react";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button, Skeleton } from "@broccoli/web-sdk/ui";

import { SandboxApprovalsDocument, SandboxSettingsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { ApprovedBuilds } from "./ApprovedBuilds";
import { BoldPart } from "./BoldPart";
import { NewSandboxDialog } from "./NewSandboxDialog";
import { SandboxTable } from "./SandboxTable";
import { sandboxState } from "./sandboxText";

/** How often the list reloads while a sandbox starts, or while the dialog shows the slot's state. */
const POLL_MS = 2_000;

/** Settings › Sandboxes: the release live runs, and every sandbox with its state; the owner only. */
export function SandboxSettings() {
  const [creating, setCreating] = useState(false);
  const { data, error, refetch, startPolling, stopPolling } = useQuery(SandboxSettingsDocument, {
    fetchPolicy: "cache-and-network",
  });
  const approvals = useQuery(SandboxApprovalsDocument);
  const overview = data?.sandboxes;
  const liveRelease = overview && t("sandboxes.release", { release: overview.release });
  const peopleSlot = overview?.slots.find(({ slot }) => slot === "PEOPLE");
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
          {liveRelease && (
            <p className="mt-1 text-sm">
              <BoldPart
                text={t("sandboxes.liveRuns", { release: liveRelease })}
                bold={liveRelease}
              />
            </p>
          )}
        </div>
        <Button type="button" onClick={() => setCreating(true)} disabled={!overview}>
          {t("sandboxes.new")}
        </Button>
      </div>
      {approvals.error ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-destructive">{t("sandboxes.approval.loadFailed")}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void approvals.refetch().catch(() => {})}
          >
            {t("sandboxes.retry")}
          </Button>
        </div>
      ) : (
        <ApprovedBuilds
          approvals={approvals.data?.sandboxes.approvedBuilds}
          onMore={(after) =>
            void approvals.fetchMore({
              variables: { after },
              updateQuery: (previous, { fetchMoreResult }) => ({
                sandboxes: {
                  ...previous.sandboxes,
                  approvedBuilds: {
                    ...fetchMoreResult.sandboxes.approvedBuilds,
                    edges: [
                      ...previous.sandboxes.approvedBuilds.edges,
                      ...fetchMoreResult.sandboxes.approvedBuilds.edges,
                    ],
                  },
                },
              }),
            })
          }
        />
      )}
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
      {overview && peopleSlot && (
        <NewSandboxDialog
          open={creating}
          onOpenChange={setCreating}
          release={overview.release}
          peopleSlot={peopleSlot}
          packages={overview.packages}
          onCreated={(sandboxId) => {
            setCreating(false);
            void navigate({ to: "/settings/sandboxes/$sandboxId", params: { sandboxId } });
          }}
        />
      )}
    </section>
  );
}
