import { t } from "@/i18n";

import {
  chooseTrigger,
  type DefinitionDraft,
  type DraftView,
  type ProcessCatalog,
  type Trigger,
} from "../../definition";
import { SelectField } from "../../fields";
import { DateTriggerFields } from "./DateTriggerFields";
import { EventTriggerFields } from "./EventTriggerFields";
import { FormTriggerFields } from "./FormTriggerFields";

type Props = {
  view: DraftView;
  catalog: ProcessCatalog;
  onChange: (definition: DefinitionDraft) => void;
};

/** What starts the process. */
export function StartPanel({ view, catalog, onChange }: Props) {
  const { definition } = view;
  const { trigger } = definition;
  return (
    <>
      <SelectField
        label={t("processBuilder.start.kind")}
        value={trigger?.kind ?? ""}
        choices={KINDS}
        onChange={(kind) => onChange(chooseTrigger(definition, kind as Trigger["kind"], catalog))}
      />
      {trigger?.kind === "on_form" && (
        <FormTriggerFields
          trigger={trigger}
          definition={definition}
          onChange={(changed) => onChange({ ...definition, trigger: changed })}
        />
      )}
      {trigger?.kind === "on_record_date" && (
        <DateTriggerFields
          trigger={trigger}
          recordTypes={catalog.recordTypes.filter(({ dateFields }) => dateFields.length > 0)}
          onChange={(changed) =>
            onChange({
              ...definition,
              trigger: changed,
              subject: { recordType: changed.recordType },
            })
          }
        />
      )}
      {trigger?.kind === "on_event" && (
        <EventTriggerFields
          trigger={trigger}
          view={view}
          events={catalog.events}
          onChange={(changed, recordType) =>
            onChange({ ...definition, trigger: changed, subject: { recordType } })
          }
        />
      )}
    </>
  );
}

const KINDS = (["on_form", "on_record_date", "on_event"] as const).map((value) => ({
  value,
  label: t(`processBuilder.start.kind.${value}`),
}));
