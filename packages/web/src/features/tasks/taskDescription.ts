import { type CustomField, customRecordFields } from "@/features/employees";
import { dateText, type RecordDescription } from "@/features/records";
import { t } from "@/i18n";

/** A task's fields as its history shows them. */
export const TASK_DESCRIPTION: RecordDescription = {
  titleField: "title",
  createdAs: { EDITED_DIRECTLY: "tasks.history.created" },
  fields: [
    {
      key: "title",
      label: t("tasks.history.title"),
      editor: "text",
      format: (value) => value,
      historyOnly: true,
    },
    {
      key: "status",
      label: t("tasks.history.status"),
      editor: "text",
      format: (value) => STATUS_LABELS[value] ?? value,
      historyOnly: true,
    },
    {
      key: "dueDate",
      label: t("tasks.history.dueDate"),
      editor: "text",
      format: dateText,
      historyOnly: true,
    },
  ],
};

/**
 * The task's description in history, with its custom fields by the keys history gives them; a
 * status change reads as what the person did, which is deciding when the task gives an outcome.
 */
export function taskDescriptionWith(
  decidesOutcome: boolean,
  customFields: readonly CustomField[],
): RecordDescription {
  const changedAs: RecordDescription["changedAs"] = ({ field, newValue }) =>
    field === "status" ? statusChangeSentence(newValue, decidesOutcome) : null;
  const custom = customRecordFields(customFields).map((field) => ({
    ...field,
    key: `fields.${field.key}`,
    historyOnly: true as const,
  }));
  return { ...TASK_DESCRIPTION, changedAs, fields: [...TASK_DESCRIPTION.fields, ...custom] };
}

/** "decided it", "marked it done" or "cancelled it". */
function statusChangeSentence(newValue: string | null, decidesOutcome: boolean): string | null {
  if (newValue === "done") {
    return t(decidesOutcome ? "tasks.history.decided" : "tasks.history.markedDone");
  }
  if (newValue === "cancelled") return t("tasks.history.cancelled");
  return null;
}

const STATUS_LABELS: Partial<Record<string, string>> = {
  to_do: t("tasks.status.TO_DO"),
  done: t("tasks.status.DONE"),
  cancelled: t("tasks.status.CANCELLED"),
};
