import { t } from "@/i18n";

import {
  type DefinitionDraft,
  type DraftView,
  type Place,
  type ProcessCatalog,
  stepTitle,
} from "../definition";
import type { ProcessDraft } from "../processDraft";
import { ApprovalPanel } from "./ApprovalPanel";
import { DetailsPanel } from "./DetailsPanel";
import { RolesPanel } from "./RolesPanel";
import { StartPanel } from "./StartPanel";
import { StepPanel } from "./StepPanel";

type Props = {
  place: Place;
  draft: ProcessDraft;
  view: DraftView;
  catalog: ProcessCatalog;
  readOnly: boolean;
  onSelect: (place: Place) => void;
  onChange: (draft: ProcessDraft) => void;
};

/** The settings of the part picked on the canvas. */
export function PlacePanel(props: Props) {
  const { place, view, readOnly } = props;
  return (
    <section
      aria-labelledby="place-title"
      className="flex min-w-0 flex-col gap-5 rounded-xl border border-border p-4"
    >
      <h2 id="place-title" className="font-semibold [overflow-wrap:anywhere]">
        {titleOf(place, view)}
      </h2>
      <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-5">
        <PlaceSettings {...props} />
      </fieldset>
    </section>
  );
}

function PlaceSettings({ place, draft, view, catalog, onSelect, onChange }: Props) {
  const changeDefinition = (definition: DefinitionDraft) => onChange({ ...draft, definition });
  switch (place.kind) {
    case "details":
      return <DetailsPanel draft={draft} onChange={onChange} />;
    case "roles":
      return <RolesPanel definition={draft.definition} onChange={changeDefinition} />;
    case "approval":
      return <ApprovalPanel view={view} onChange={changeDefinition} />;
    case "step": {
      const step = draft.definition.steps.find(({ key }) => key === place.key);
      if (!step) return null;
      return (
        <StepPanel
          // Another step starts with its own fields, not what was typed into this one's.
          key={step.key}
          step={step}
          view={view}
          onChange={changeDefinition}
          onRemoved={() => onSelect({ kind: "start" })}
        />
      );
    }
    default:
      return <StartPanel view={view} catalog={catalog} onChange={changeDefinition} />;
  }
}

function titleOf(place: Place, view: DraftView): string {
  switch (place.kind) {
    case "details":
      return t("processBuilder.details");
    case "roles":
      return t("processBuilder.roles");
    case "approval":
      return t("processBuilder.approval");
    case "step":
      return stepTitle(place.key, view);
    default:
      return t("processBuilder.start");
  }
}
