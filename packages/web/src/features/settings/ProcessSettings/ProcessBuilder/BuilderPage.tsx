import { Button, DiscardPrompt, Tabs, TabsList, TabsPanel, TabsTab } from "@getbroccoli/web-sdk/ui";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { t } from "@/i18n";
import { PageHeader } from "@/shell";

import { draftViewOf, type Place, type ProcessCatalog } from "../definition";
import { DefinitionTab } from "../DefinitionTab";
import { PreviewTab } from "../PreviewTab";
import type { BuilderProcess } from "../processDraft";
import { ProcessStatusPill } from "../ProcessStatusPill";
import { RunsTab } from "../RunsTab";
import type { SampleEdits } from "../sampleCase";
import { BuilderMenu } from "./BuilderMenu";
import { useProcessDraft } from "./useProcessDraft";

type Props = {
  process: BuilderProcess;
  catalog: ProcessCatalog;
  onClose: () => void;
};

/** A process's page: its steps to edit, a preview of the draft on screen, and its runs. */
export function BuilderPage({ process, catalog, onClose }: Props) {
  const [tab, setTab] = useState<BuilderTab>("steps");
  const [place, setPlace] = useState<Place>({ kind: "start" });
  // Kept here, so the example survives going back to change a step.
  const [sampleEdits, setSampleEdits] = useState<SampleEdits>({});
  const [isGone, setIsGone] = useState(false);
  const { draft, setDraft, isUnsaved, isBusy, failure, save, publish, startOver } =
    useProcessDraft(process);
  const view = useMemo(() => draftViewOf(draft.definition, catalog), [draft.definition, catalog]);
  const hasDraft = isUnsaved || process.draftVersion !== null;

  const saveAndSay = async () => {
    if (await save()) toast.success(t("processBuilder.saved"));
  };
  const publishAndSay = async () => {
    if (!(await publish())) return;
    toast.success(t(process.isOn ? "processBuilder.published" : "processBuilder.publishedOff"));
  };

  return (
    <section className="flex flex-col gap-4">
      <Tabs value={tab} onValueChange={(next: BuilderTab) => setTab(next)} className="gap-4">
        <PageHeader
          title={draft.name.trim() || t("processBuilder.untitled")}
          description={
            <span className="flex flex-wrap items-center gap-2">
              <ProcessStatusPill process={process} />
              {draft.description}
            </span>
          }
          actions={
            !process.isBuiltIn && (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={!isUnsaved || isBusy}
                  onClick={() => void saveAndSay()}
                >
                  {t("processBuilder.save")}
                </Button>
                <Button disabled={!hasDraft || isBusy} onClick={() => void publishAndSay()}>
                  {t("processBuilder.publish")}
                </Button>
                <BuilderMenu
                  process={process}
                  hasDraft={hasDraft}
                  disabled={isBusy}
                  onDiscarded={startOver}
                  onGone={() => {
                    setIsGone(true);
                    onClose();
                  }}
                />
              </div>
            )
          }
          trail={[
            { label: t("settings.title"), to: "/settings" },
            { label: t("settings.processes.title"), to: "/settings/processes" },
          ]}
          tabs={
            <TabsList aria-label={t("processBuilder.tabs")}>
              {TABS.map((value) => (
                <TabsTab key={value} value={value} className="pt-2">
                  {t(`processBuilder.tab.${value}`)}
                </TabsTab>
              ))}
            </TabsList>
          }
        />
        {failure && (
          <p role="alert" className="text-sm text-destructive">
            {failure}
          </p>
        )}
        {process.isBuiltIn && (
          <p className="text-sm text-muted-foreground">{t("processBuilder.builtIn")}</p>
        )}
        <TabsPanel value="steps">
          <DefinitionTab
            draft={draft}
            view={view}
            catalog={catalog}
            readOnly={process.isBuiltIn}
            place={place}
            onSelect={setPlace}
            onChange={(next) => !process.isBuiltIn && setDraft(next)}
          />
        </TabsPanel>
        <TabsPanel value="preview">
          <PreviewTab view={view} edits={sampleEdits} onEdit={setSampleEdits} />
        </TabsPanel>
        <TabsPanel value="runs">
          <RunsTab processKey={process.key} />
        </TabsPanel>
      </Tabs>
      <DiscardPrompt unsaved={isUnsaved && !isGone} />
    </section>
  );
}

type BuilderTab = "steps" | "preview" | "runs";
const TABS: BuilderTab[] = ["steps", "preview", "runs"];
