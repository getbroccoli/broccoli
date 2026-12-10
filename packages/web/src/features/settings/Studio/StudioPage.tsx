import { Button, Skeleton, Tabs, TabsList, TabsPanel, TabsTab } from "@getbroccoli/web-sdk/ui";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";

import { ConnectAgentBlock } from "@/features/mcpAgents";
import { t } from "@/i18n";

import { ConfirmDialog } from "./ConfirmDialog";
import { PreviewChangedDialog } from "./PreviewChangedDialog";
import { PublishedTab } from "./PublishedTab";
import { StudioTab } from "./StudioTab";
import { UndoDialog } from "./UndoDialog";
import type { PublishValues } from "./useStudioPublish";
import { useStudioPublish } from "./useStudioPublish";
import type { UndoValues } from "./useStudioUndo";
import { useStudioUndo } from "./useStudioUndo";
import { useStudioPolling } from "./useStudioPolling";

/** Settings › Studio: the owner tries their agent's preview, publishes it, and undoes a publish. */
export function StudioPage() {
  const publish = useStudioPublish();
  const undo = useStudioUndo();
  const { data, dismissedAttemptId, dismiss, error, refetch, unreachable } = useStudioPolling(
    publish.lost ?? undo.lost,
  );
  const { tab } = useSearch({ from: "/_authenticated/settings/studio" });
  const navigate = useNavigate({ from: "/settings/studio" });
  // The values Publish sends, kept from the card the owner confirmed.
  const [publishing, setPublishing] = useState<PublishValues | null>(null);
  // The preview values that made Publish stop, for the dialog about the change.
  const [tried, setTried] = useState<PublishValues | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [undoPrevious, setUndoPrevious] = useState<string | null>(null);
  const overview = data?.sandboxes;
  const connected = Boolean(data?.myAgentConnection);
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
    const outcome = await publish.confirm(publishing);
    if (outcome === "failed") return false;
    setPublishing(null);
    if (outcome === "changed") setTried(publishing);
    return true;
  };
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
    <section aria-labelledby="studio-title" className="flex flex-col gap-6">
      <div className="flex max-w-[62ch] flex-col gap-1">
        <h2 id="studio-title" className="text-lg font-semibold">
          {t("studio.title")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {connected ? t("studio.description") : t("studio.description.noAgent")}
        </p>
      </div>
      {data ? (
        connected && overview ? (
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
                liveCopy={data.previewSettings.liveCopy}
                dismissedAttemptId={dismissedAttemptId}
                unreachable={unreachable}
                onPublish={openPublish}
                onUndo={openUndo}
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
          <ConnectAgentBlock selfHosted={data.setup.mode === "SELF_HOSTED"} />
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
        title={t("studio.publish.title", { version: publishing?.version ?? "" })}
        description={t("studio.publish.description")}
        confirmLabel={t("studio.publish.confirm")}
        pending={publish.pending}
        error={publish.error ?? undefined}
        onConfirm={confirmPublish}
      />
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
