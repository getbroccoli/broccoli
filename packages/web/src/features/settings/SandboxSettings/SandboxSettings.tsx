import { useQuery } from "@apollo/client/react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button, Skeleton } from "@broccoli/web-sdk/ui";

import { SandboxSettingsDocument, type SandboxSettingsQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { NewSandboxDialog } from "./NewSandboxDialog";
import { SandboxStateLabel } from "./SandboxStateLabel";
import { buildText, lastUsedText, sandboxState } from "./sandboxText";
import { useOpenSandbox } from "./useOpenSandbox";

/** How often the list reloads while a sandbox starts, or while the dialog waits for a free slot. */
const POLL_MS = 2_000;

/** Settings › Sandboxes: the release live runs, and every sandbox with its state; the owner only. */
export function SandboxSettings() {
  const [creating, setCreating] = useState(false);
  const { data, error, refetch, startPolling, stopPolling } = useQuery(SandboxSettingsDocument, {
    fetchPolicy: "cache-and-network",
  });
  const overview = data?.sandboxes;
  const peopleSlot = overview?.slots.find(({ slot }) => slot === "PEOPLE");
  // Runs start and runners connect outside the page: poll while the owner waits for either.
  const waiting = Boolean(
    overview?.items.some(({ run }) => sandboxState(run) === "starting") ||
    (creating && peopleSlot && peopleSlot.readout !== "SLOT_FREE"),
  );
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
          {overview && <LiveRelease release={overview.release} />}
        </div>
        <Button type="button" onClick={() => setCreating(true)} disabled={!overview}>
          {t("sandboxes.new")}
        </Button>
      </div>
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
          onCreated={(sandboxId) => {
            setCreating(false);
            void navigate({ to: "/settings/sandboxes/$sandboxId", params: { sandboxId } });
          }}
        />
      )}
    </section>
  );
}

/** "Live runs **Broccoli 0.9.2** with no module packages." */
function LiveRelease({ release }: { release: string }) {
  const name = t("sandboxes.release", { release });
  const [before, after] = t("sandboxes.liveRuns", { release: name }).split(name);
  return (
    <p className="mt-1 text-sm">
      {before}
      <b className="font-medium">{name}</b>
      {after}
    </p>
  );
}

type Overview = SandboxSettingsQuery["sandboxes"];

function SandboxTable({ overview }: { overview: Overview }) {
  const { open, opening, error } = useOpenSandbox();
  const now = new Date();

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-base font-semibold">{t("sandboxes.yours")}</h3>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {overview.items.length === 0 ? (
        <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
          {t("sandboxes.empty")}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted text-left">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("sandboxes.column.sandbox")}
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("sandboxes.column.startingData")}
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("sandboxes.column.slot")}
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("sandboxes.column.state")}
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  {t("sandboxes.column.lastUsed")}
                </th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">{t("sandboxes.column.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {overview.items.map((sandbox) => {
                const state = sandboxState(sandbox.run);
                return (
                  <tr key={sandbox.id} className="border-t border-border">
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      <Link
                        to="/settings/sandboxes/$sandboxId"
                        params={{ sandboxId: sandbox.id }}
                        className="font-medium [overflow-wrap:anywhere] hover:underline"
                      >
                        {sandbox.name}
                      </Link>
                      <div className="text-muted-foreground">
                        {buildText(sandbox.release, overview.release)}
                      </div>
                    </th>
                    <td className="px-4 py-3">
                      {t(`sandboxes.startingData.${sandbox.startingData}`)}
                    </td>
                    <td className="px-4 py-3">{t(`sandboxes.slot.${sandbox.slot}`)}</td>
                    <td className="px-4 py-3">
                      <SandboxStateLabel state={state} />
                    </td>
                    <td className="px-4 py-3">
                      {lastUsedText(sandbox.lastUsedAt, now, state === "running")}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {state === "running" && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={opening}
                          onClick={() => void open(sandbox.id)}
                        >
                          {t("sandboxes.open")}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
