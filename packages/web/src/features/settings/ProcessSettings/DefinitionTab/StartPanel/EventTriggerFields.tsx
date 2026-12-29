import { t } from "@/i18n";

import type { DraftView, EventTrigger, ProcessCatalog } from "../../definition";
import { SelectField } from "../../fields";
import { ConditionFields } from "../ConditionFields";

type Props = {
  trigger: EventTrigger;
  view: DraftView;
  events: ProcessCatalog["events"];
  /** With the kind of record the event is about. */
  onChange: (trigger: EventTrigger, recordType: string) => void;
};

export function EventTriggerFields({ trigger, view, events, onChange }: Props) {
  const recordTypeOf = (event: string) =>
    events.find(({ type }) => type === event)?.recordType ??
    view.definition.subject?.recordType ??
    "";
  return (
    <>
      <SelectField
        label={t("processBuilder.start.event.label")}
        value={trigger.event}
        choices={events.map(({ type, label }) => ({ value: type, label }))}
        onChange={(event) =>
          onChange({ kind: "on_event", event, run: "after_commit" }, recordTypeOf(event))
        }
      />
      <ConditionFields
        legend={t("processBuilder.start.event.when")}
        hint={t("processBuilder.start.event.whenHint")}
        clauses={trigger.when ?? []}
        view={view}
        onChange={(when) => onChange({ ...trigger, when }, recordTypeOf(trigger.event))}
      />
    </>
  );
}
