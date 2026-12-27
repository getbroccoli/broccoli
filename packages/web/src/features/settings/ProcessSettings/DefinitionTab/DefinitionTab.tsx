import { Button } from "@getbroccoli/web-sdk/ui";
import { useRef } from "react";

import { t } from "@/i18n";

import { addStep, type DraftView, type Place, type ProcessCatalog } from "../definition";
import type { ProcessDraft } from "../processDraft";
import { PlacePanel } from "./PlacePanel";
import { ProblemList } from "./ProblemList";
import { ProcessCanvas } from "./ProcessCanvas";
import { useProblemLines } from "./useProblemLines";

type Props = {
  draft: ProcessDraft;
  view: DraftView;
  catalog: ProcessCatalog;
  readOnly: boolean;
  /** Whether there are changes to publish. */
  hasDraft: boolean;
  place: Place;
  onSelect: (place: Place) => void;
  onChange: (draft: ProcessDraft) => void;
};

/** The process on a canvas, the settings of the part picked there, and what to fix. */
export function DefinitionTab(props: Props) {
  const { draft, view, readOnly, hasDraft, place, onSelect, onChange } = props;
  const problems = useProblemLines(view);
  const panel = useRef<HTMLDivElement>(null);
  const select = (next: Place) => {
    // Only an empty process has no step to show, so it gets its first.
    if (next.kind === "steps") return addAfter(null);
    onSelect(next);
    // On a phone the settings are below the canvas; on a desktop they already show.
    panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const addAfter = (stepKey: string | null) => {
    const { definition, key } = addStep(draft.definition, stepKey);
    onChange({ ...draft, definition });
    select({ kind: "step", key });
  };
  const lastStep = draft.definition.steps.at(-1)?.key ?? null;
  const addedAfter = place.kind === "step" ? place.key : lastStep;
  const showsChecks = hasDraft || problems.failed || Boolean(problems.lines?.length);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-[calc(var(--page-header-height)+1rem)]">
        <div className="flex flex-wrap gap-2">
          {!readOnly && (
            <Button type="button" size="sm" onClick={() => addAfter(addedAfter)}>
              {t("processBuilder.addStep")}
            </Button>
          )}
          {OTHER_PLACES.map((kind) => (
            <Button
              key={kind}
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={place.kind === kind}
              className="aria-pressed:bg-muted"
              onClick={() => select({ kind })}
            >
              {t(`processBuilder.${kind}`)}
            </Button>
          ))}
        </div>
        {!readOnly && !draft.definition.trigger && (
          <p className="text-sm text-muted-foreground">{t("processBuilder.newDraft")}</p>
        )}
        {!readOnly && showsChecks && <ProblemList {...problems} onSelect={select} />}
        <ProcessCanvas
          view={view}
          place={place}
          problemPlaces={problems.lines?.map((line) => line.place) ?? []}
          onSelect={select}
          onAddAfter={readOnly ? undefined : addAfter}
        />
      </div>
      <div
        ref={panel}
        className="min-w-0 scroll-mt-4 lg:sticky lg:top-[calc(var(--page-header-height)+1rem)]"
      >
        <PlacePanel {...props} onSelect={select} />
      </div>
    </div>
  );
}

const OTHER_PLACES = ["details", "roles", "approval"] as const;
