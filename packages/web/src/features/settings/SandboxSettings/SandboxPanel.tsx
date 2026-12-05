import { useQuery } from "@apollo/client/react";
import { Cube, X } from "@phosphor-icons/react";
import { useEffect } from "react";
import { usePayloadMutation } from "@broccoli/web-sdk/data";
import {
  Button,
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  Skeleton,
} from "@broccoli/web-sdk/ui";

import {
  SandboxSettingsDocument,
  StopSandboxDocument,
  StoredSandboxDocument,
  type StoredSandboxQuery,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { SandboxStateLabel } from "./SandboxStateLabel";
import { sandboxState } from "./sandboxText";
import { useOpenSandbox } from "./useOpenSandbox";

/** How often the panel reloads while its sandbox starts. */
const POLL_MS = 2_000;

type Props = {
  sandboxId: string;
  onClose: () => void;
};

/** One sandbox over the list: its build, and Open and Stop while it runs. */
export function SandboxPanel({ sandboxId, onClose }: Props) {
  const { data, error, loading, refetch, startPolling, stopPolling } = useQuery(
    StoredSandboxDocument,
    { variables: { id: sandboxId }, fetchPolicy: "cache-and-network" },
  );
  const sandbox = data?.storedSandbox;
  const starting = sandbox ? sandboxState(sandbox.run) === "starting" : false;
  useEffect(() => {
    if (!starting) return;
    startPolling(POLL_MS);
    return stopPolling;
  }, [starting, startPolling, stopPolling]);

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      {/* Full screen on a phone, as the other settings panels. */}
      <SheetContent
        aria-describedby={undefined}
        className="max-md:inset-0 max-md:w-full max-md:rounded-none max-md:border-0"
      >
        {sandbox ? (
          <SandboxDetails sandbox={sandbox} />
        ) : (
          <div className="flex flex-col gap-4 p-6">
            <div className="flex items-center justify-between">
              <SheetTitle className="text-base">
                {loading ? <Skeleton className="h-6 w-48" /> : null}
                {!loading && t(error ? "sandboxes.loadFailed" : "sandboxes.notFound")}
              </SheetTitle>
              <CloseIcon />
            </div>
            {!loading && error && (
              <Button
                variant="outline"
                size="sm"
                className="self-start"
                onClick={() => void refetch()}
              >
                {t("sandboxes.retry")}
              </Button>
            )}
            {loading && <Skeleton className="h-40 w-full" />}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

type Sandbox = NonNullable<StoredSandboxQuery["storedSandbox"]>;

function SandboxDetails({ sandbox }: { sandbox: Sandbox }) {
  const state = sandboxState(sandbox.run);
  const liveRelease = useQuery(SandboxSettingsDocument, { fetchPolicy: "cache-first" }).data
    ?.sandboxes.release;
  const { open, opening, error: openError } = useOpenSandbox();
  const [stopSandbox, stopping] = usePayloadMutation(StopSandboxDocument, {
    refetch: [SandboxSettingsDocument],
  });
  const creator = sandbox.createdByAgent
    ? t("sandboxes.panel.agentOf", { person: sandbox.createdBy })
    : sandbox.createdBy;
  const stopFailed =
    stopping.payloadError?.message ?? (stopping.error && t("sandboxes.actionFailed"));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-6 py-5">
        <span className="flex size-10 items-center justify-center rounded-lg bg-muted">
          <Cube aria-hidden className="size-[18px]" />
        </span>
        <div className="min-w-[220px] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <SheetTitle className="text-lg [overflow-wrap:anywhere]">{sandbox.name}</SheetTitle>
            <SandboxStateLabel state={state} pill />
          </div>
          <p className="text-sm text-muted-foreground">
            {t("sandboxes.panel.subtitle", {
              slot: t(`sandboxes.slot.${sandbox.slot}`),
              // The subtitle reads as one sentence: "People slot · demo data · created by …".
              startingData: t(`sandboxes.startingData.${sandbox.startingData}`).toLowerCase(),
              who: creator,
            })}
          </p>
        </div>
        {state === "running" && (
          <Button type="button" size="sm" disabled={opening} onClick={() => void open(sandbox.id)}>
            {t("sandboxes.open")}
          </Button>
        )}
        <CloseIcon />
      </header>
      <div className="flex flex-1 flex-col gap-7 overflow-y-auto p-6">
        {(openError || stopFailed) && (
          <p role="alert" className="text-sm text-destructive">
            {openError ?? stopFailed}
          </p>
        )}
        <section className="flex flex-col gap-3">
          <h3 className="text-base font-semibold">{t("sandboxes.panel.build")}</h3>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-border px-4 py-3.5">
              <div className="text-[10.5px] font-medium tracking-wide text-muted-foreground uppercase">
                {t("sandboxes.panel.broccoli")}
              </div>
              <div className="mt-1 text-sm font-medium">{sandbox.release}</div>
              {sandbox.release === liveRelease && (
                <div className="text-[12.5px] text-muted-foreground">
                  {t("sandboxes.panel.sameAsLive")}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
      <footer className="flex items-center justify-between gap-2 border-t border-border px-6 py-3">
        <div className="flex gap-2">
          {(state === "running" || state === "starting") && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={stopping.loading}
              onClick={() => void stopSandbox({ variables: { id: sandbox.id } }).catch(() => null)}
            >
              {t("sandboxes.stop")}
            </Button>
          )}
        </div>
        <SheetClose render={<Button type="button" variant="outline" />}>
          {t("sandboxes.close")}
        </SheetClose>
      </footer>
    </div>
  );
}

function CloseIcon() {
  return (
    <SheetClose render={<Button variant="ghost" size="icon" aria-label={t("sandboxes.close")} />}>
      <X />
    </SheetClose>
  );
}
