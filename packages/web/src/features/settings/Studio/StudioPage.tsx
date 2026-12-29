import { useQuery } from "@apollo/client/react";
import { WorkspaceMenuDocument } from "@getbroccoli/web-sdk/graphql";
import { Button, Skeleton, Tabs, TabsList, TabsPanel, TabsTab } from "@getbroccoli/web-sdk/ui";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";

import { ModuleMenuDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { agentCanBuild } from "./agentCanBuild";
import { ConfirmDialog } from "./ConfirmDialog";
import { moduleMenuEntryOf } from "./moduleMenu";
import { PreviewChangedDialog } from "./PreviewChangedDialog";
import { PublishedTab } from "./PublishedTab";
import { studioCard } from "./studioCard";
import { StudioIntro } from "./StudioIntro";
import { StudioTab } from "./StudioTab";
import { UndoDialog } from "./UndoDialog";
import type { PublishValues } from "./useStudioPublish";
import { publishValuesOf, useStudioPublish } from "./useStudioPublish";
import type { UndoValues } from "./useStudioUndo";
import { useStudioUndo } from "./useStudioUndo";
import { useStudioPolling } from "./useStudioPolling";

/**
 * Studio: the owner previews their agent's work, publishes it, and undoes a publish. `?publish=<run>`,
 * from the preview's own Publish…, opens the publish dialog when that run is still the ready one.
 */
export function StudioPage() {
  const publish = useStudioPublish();
  const undo = useStudioUndo();
  const menuRead = useQuery(ModuleMenuDocument, { fetchPolicy: "cache-first" });
  // `.retain()` lets the refresh finish after Studio closes, so the navigation sees the new menu.
  const refreshMenu = useCallback(
    () => menuRead.observable.refetch().retain(),
    [menuRead.observable],
  );
  const {
    data,
    dismissedAttemptId,
    dismiss,
    error,
    refetch,
    unreachable,
    beginPublish,
    cancelPublish,
    publishRequested,
  } = useStudioPolling(undo.lost, refreshMenu);
  const company = useQuery(WorkspaceMenuDocument, { fetchPolicy: "cache-first" }).data?.company;
  const menu = {
    pages: menuRead.data?.appMenu ?? [],
    processes: menuRead.data?.manualProcesses ?? [],
  };
  const { tab, publish: publishAsked } = useSearch({ from: "/_authenticated/settings/studio" });
  const navigate = useNavigate({ from: "/settings/studio" });
  // The values Publish sends, kept from the card the owner confirmed.
  const [publishing, setPublishing] = useState<PublishValues | null>(null);
  // The preview values that made Publish stop, for the dialog about the change.
  const [tried, setTried] = useState<PublishValues | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [undoPrevious, setUndoPrevious] = useState<string | null>(null);
  const overview = data?.sandboxes;
  const connected = data !== undefined && agentCanBuild(data, new Date());
  // Without an agent, its last preview and publishes still show here.
  const started =
    connected ||
    Boolean(overview?.preview ?? overview?.activeRelease ?? overview?.lastPublishAttempt);
  const employee = data?.me?.employee;
  const personName = employee
    ? `${employee.firstName} ${employee.lastName}`
    : (data?.me?.email ?? "");

  const openPublish = (values: PublishValues) => {
    publish.reset();
    setPublishing(values);
  };
  const confirmPublish = async () => {
    if (!publishing) return false;
    beginPublish();
    setPublishing(null);
    const outcome = await publish.confirm(publishing);
    if (outcome !== "published") cancelPublish();
    if (outcome === "failed") {
      setPublishing(publishing);
      return false;
    }
    if (outcome === "changed") setTried(publishing);
    return true;
  };
  // `?publish` opens the dialog once, on Studio's first read; the card shows what changed when it cannot.
  const [publishAskHandled, setPublishAskHandled] = useState(false);
  if (publishAsked && overview && !publishAskHandled) {
    setPublishAskHandled(true);
    const values = publishValuesOf(overview);
    const card = studioCard(overview, new Date(), dismissedAttemptId, publishRequested);
    if (values?.runId === publishAsked && card.publish === "enabled") setPublishing(values);
  }
  useEffect(() => {
    if (!publishAskHandled) return;
    void navigate({ search: (previous) => ({ ...previous, publish: undefined }), replace: true });
  }, [publishAskHandled, navigate]);
  const openUndo = () => {
    undo.reset();
    setUndoing(true);
  };
  const confirmUndo = async (values: UndoValues) => {
    const done = await undo.confirm(values);
    if (!done) return false;
    setUndoPrevious(values.previous);
    setUndoing(false);
    return true;
  };

  return (
    <section className="flex flex-col gap-6">
      {(!data || connected) && (
        <p className="max-w-[62ch] text-sm text-muted-foreground">{t("studio.description")}</p>
      )}
      {data ? (
        started && overview ? (
          <Tabs
            value={tab}
            onValueChange={(value: string) => {
              if (value !== "studio" && value !== "published") return;
              void navigate({ search: (previous) => ({ ...previous, tab: value }) });
            }}
          >
            <TabsList aria-label={t("studio.tabs.label")}>
              <TabsTab value="studio" className="pt-2">
                {t("studio.tab.studio")}
              </TabsTab>
              <TabsTab value="published" className="pt-2">
                {t("studio.tab.published")}
              </TabsTab>
            </TabsList>
            <TabsPanel value="studio">
              <StudioTab
                overview={overview}
                personName={personName}
                connected={connected}
                dismissedAttemptId={dismissedAttemptId}
                publishRequested={publishRequested}
                unreachable={unreachable}
                onPublish={openPublish}
                onDismiss={() => {
                  if (overview.lastPublishAttempt) dismiss(overview.lastPublishAttempt.id);
                }}
              />
            </TabsPanel>
            <TabsPanel value="published">
              <PublishedTab undoPrevious={undoPrevious} onUndo={openUndo} />
            </TabsPanel>
          </Tabs>
        ) : (
          <StudioIntro />
        )
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-destructive">{t("studio.loadFailed")}</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            {t("studio.retry")}
          </Button>
        </div>
      ) : (
        <Skeleton className="h-40 rounded-xl" />
      )}
      <ConfirmDialog
        open={publishing !== null}
        onOpenChange={(open) => !open && setPublishing(null)}
        title={t("studio.publish.title")}
        description={publishDescription(
          company?.name ?? t("workspace.name"),
          publishing?.menuLabel ??
            moduleMenuEntryOf(menu, publishing?.module ?? null)?.label ??
            null,
        )}
        confirmLabel={t("studio.publish.confirm")}
        pending={publish.pending}
        error={publish.error ?? undefined}
        onConfirm={confirmPublish}
      >
        <p className="text-sm">{t("studio.publish.sample")}</p>
        <p className="text-sm">{t("studio.publish.pause")}</p>
        <p className="text-xs text-muted-foreground">
          {t("studio.publish.version", { version: publishing?.version ?? "" })}
        </p>
      </ConfirmDialog>
      <PreviewChangedDialog tried={tried} onClose={() => setTried(null)} />
      <UndoDialog
        open={undoing}
        release={overview?.activeRelease ?? null}
        pending={undo.pending}
        error={undo.error ?? undefined}
        onOpenChange={(open) => !open && setUndoing(false)}
        onConfirm={confirmUndo}
      />
    </section>
  );
}

/** What publishing gives the team: the preview's menu label, else live's, else the version. */
function publishDescription(company: string, moduleLabel: string | null): string {
  return moduleLabel
    ? t("studio.publish.description", { company, module: moduleLabel })
    : t("studio.publish.descriptionNoModule", { company });
}
