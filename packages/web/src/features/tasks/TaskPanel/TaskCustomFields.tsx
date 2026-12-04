import { useState } from "react";
import { PayloadFailure, useCache, usePayloadMutation } from "@broccoli/web-sdk/data";
import { SECTION_LABEL } from "@broccoli/web-sdk/tasks";

import {
  type TaskCustomFieldsFragment,
  UpdateTaskFieldsDocument,
  type UpdateTaskFieldsMutation,
} from "@/__generated__/graphql";
import {
  customFieldMessage,
  customRecordFields,
  customValues,
  PersonField,
  valueJsonOf,
} from "@/features/employees";
import { EditableField, EditBar } from "@/features/records";
import { t } from "@/i18n";

import { addTaskHistoryLine, forgetStaleTask } from "../cache";

type Props = { task: TaskCustomFieldsFragment };

/**
 * A task's custom fields, edited in place with one Save while the viewer may change them; hidden
 * when it has none. A refused save keeps every edit and shows why.
 */
export function TaskCustomFields({ task }: Props) {
  const cache = useCache();
  const [edits, setEdits] = useState<Edits>({});
  const [reason, setReason] = useState("");
  const [update, { loading: saving, error, payloadError, reset }] = usePayloadMutation(
    UpdateTaskFieldsDocument,
    {
      update: (cache, { data }) => addTaskHistoryLine(cache, data?.tasks.updateFields),
    },
  );
  if (task.fields.length === 0) return null;

  const customFields = task.fields.map(({ field }) => field);
  const fields = customRecordFields(customFields);
  const saved = customValues(task.fields);
  const editable = new Set(task.access.editableFields);
  // A refused value shows on its field; any other failure shows on the bar.
  const failed =
    Boolean(error) || (payloadError && payloadError.__typename !== "InvalidInputError");
  const changed = fields.filter(
    ({ key }) => edits[key] !== undefined && (edits[key].value || null) !== saved[key],
  );

  const cancel = () => {
    setEdits({});
    setReason("");
    reset();
  };

  const save = async () => {
    if (saving) return;
    const typeOf = (id: string) => customFields.find((field) => field.id === id)?.type;
    try {
      await update({
        variables: {
          input: {
            id: task.id,
            fields: changed.map(({ key }) => ({
              fieldId: key,
              valueJson: valueJsonOf(typeOf(key)!, edits[key]!.value),
            })),
            changeReason: reason.trim() || null,
          },
        },
      });
      cancel();
    } catch (failure) {
      const refused =
        failure instanceof PayloadFailure ? (failure.payloadError as SaveError) : null;
      if (refused?.__typename !== "InvalidInputError") {
        // Done or gone meanwhile: the panel loads the task again as it now stands.
        if (refused) forgetStaleTask(cache, task.id);
        return;
      }
      const messages = new Map(
        refused.fields.map(({ field, code }) => [
          field,
          customFieldMessage(typeOf(field) ?? "TEXT", code),
        ]),
      );
      setEdits((current) =>
        Object.fromEntries(
          Object.entries(current).map(([key, edit]) => [
            key,
            { value: edit!.value, error: messages.get(key) },
          ]),
        ),
      );
    }
  };

  return (
    <section aria-labelledby="task-custom-fields" className="flex flex-col gap-3">
      <h3 id="task-custom-fields" className={SECTION_LABEL}>
        {t("tasks.panel.customFields")}
      </h3>
      <div className="overflow-hidden rounded-xl border border-border">
        {fields.map((field) => {
          const Row = customFields.some(({ id, type }) => id === field.key && type === "PERSON")
            ? PersonField
            : EditableField;
          return (
            <Row
              key={field.key}
              field={field}
              recordId={task.id}
              saved={saved[field.key] ?? null}
              draft={edits[field.key]?.value}
              error={edits[field.key]?.error}
              disabled={saving}
              readOnly={!editable.has(field.key)}
              onEdit={(value) => setEdits((current) => ({ ...current, [field.key]: { value } }))}
              onRevert={() =>
                setEdits((current) => {
                  const rest = { ...current };
                  delete rest[field.key];
                  return rest;
                })
              }
            />
          );
        })}
      </div>
      {changed.length > 0 && (
        <EditBar
          changedLabels={changed.map(({ label }) => label)}
          reason={reason}
          onReasonChange={setReason}
          saving={saving}
          failureMessage={failed ? t("records.edit.failed") : null}
          onCancel={cancel}
          onSave={() => void save()}
        />
      )}
    </section>
  );
}

/** The unsaved fields: each new value, and why the last save refused it until it changes. */
type Edits = Partial<Record<string, { value: string; error?: string }>>;

type SaveError = UpdateTaskFieldsMutation["tasks"]["updateFields"]["error"];
