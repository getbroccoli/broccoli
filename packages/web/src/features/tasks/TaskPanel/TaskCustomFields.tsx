import { useBlocker } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { isFieldShown } from "@getbroccoli/sdk/customFields";
import { PayloadFailure, useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { SECTION_LABEL } from "@getbroccoli/web-sdk/tasks";

import {
  type TaskCustomFieldsFragment,
  TaskCustomFieldsFragmentDoc,
  UpdateTaskFieldsDocument,
  type UpdateTaskFieldsMutation,
} from "@/__generated__/graphql";
import {
  customFieldMessage,
  customRecordFields,
  customValues,
  DiscardChangesDialog,
  PersonField,
  useCustomFieldPeople,
  valueJsonOf,
} from "@/features/employees";
import { addHistoryLineOnLoad, EditableField, EditBar } from "@/features/records";
import { t } from "@/i18n";

import { forgetStaleTask } from "../cache";

type Props = { task: TaskCustomFieldsFragment & { title: string } };

/**
 * A task's custom fields, edited in place with one Save while the viewer may change them; hidden
 * when it has none. A refused value keeps every edit and shows why; leaving with edits asks first.
 */
export function TaskCustomFields({ task }: Props) {
  const cache = useCache();
  const [edits, setEdits] = useState<Edits>({});
  const [reason, setReason] = useState("");
  const [update, { loading: saving, error, reset }] = usePayloadMutation(UpdateTaskFieldsDocument);
  // Saves' lines waiting for the history's first page; none wait once the panel closes.
  const historyWaits = useRef<(() => void)[] | null>(null);
  useEffect(() => {
    historyWaits.current = [];
    return () => {
      historyWaits.current?.forEach((stop) => stop());
      historyWaits.current = null;
    };
  }, []);
  const customFields = task.fields.map(({ field }) => field);
  const people = task.fields.filter(({ field }) => field.type === "PERSON");
  // The names of the people its fields hold, in one read.
  useCustomFieldPeople(people.map(({ valueJson }) => valueJson as string | null));
  const fields = customRecordFields(customFields);
  const saved = customValues(task.fields);
  const editable = new Set(task.access.editableFields);
  // Only what the viewer may still change counts as a draft: a task done meanwhile drops it.
  const draftOf = (key: string, draft = edits) => (editable.has(key) ? draft[key] : undefined);
  const changedIn = (draft: Edits) =>
    fields.filter(
      ({ key }) =>
        draftOf(key, draft) !== undefined && (draftOf(key, draft)!.value || null) !== saved[key],
    );
  const changed = changedIn(edits);
  // A task deleted or refused meanwhile has left the cache; its draft cannot be saved, so leaving asks nothing.
  const unsaved = () =>
    changed.length > 0 &&
    cache.readFragment({
      fragment: TaskCustomFieldsFragmentDoc,
      fragmentName: "TaskCustomFields",
      id: cache.identify(task),
    }) !== null;
  const blocker = useBlocker({
    shouldBlockFn: unsaved,
    enableBeforeUnload: unsaved,
    withResolver: true,
  });
  // A save can finish while navigation is already waiting for the discard decision.
  useEffect(() => {
    if (blocker.status === "blocked" && changed.length === 0) blocker.proceed();
  }, [blocker, changed.length]);
  // A field shows by the values as edited, so changing its controlling field shows or hides it at once.
  const current = Object.fromEntries(
    fields.map(({ key }) => [key, draftOf(key)?.value ?? saved[key]]),
  );
  const shown = fields.filter(({ key }) =>
    isFieldShown(customFields.find(({ id }) => id === key) ?? {}, current),
  );
  if (shown.length === 0) return null;

  const cancel = () => {
    setEdits({});
    setReason("");
    reset();
  };

  // A reason and a failed save belong to the edits they came with; with none left, both go.
  const edit = (draft: Edits) => {
    setEdits(draft);
    if (changedIn(draft).length > 0) return;
    setReason("");
    reset();
  };

  const save = async () => {
    if (saving) return;
    const typeOf = (id: string) => customFields.find((field) => field.id === id)?.type;
    // A new attempt starts without the last one's refusals.
    setEdits((current) => mapEdits(current, ({ value }) => ({ value })));
    try {
      const payload = await update({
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
      if (payload.historyLine && historyWaits.current) {
        historyWaits.current.push(
          addHistoryLineOnLoad(cache, {
            recordType: "TASK",
            recordId: task.id,
            line: payload.historyLine,
          }),
        );
      }
      cancel();
    } catch (failure) {
      const refused =
        failure instanceof PayloadFailure ? (failure.payloadError as SaveError) : null;
      if (!refused) return;
      if (refused.__typename !== "InvalidInputError") {
        // Done or gone meanwhile: say so, then load the task again as it now stands.
        toast.error(refused.message);
        forgetStaleTask(cache, task.id);
        return;
      }
      const messages = new Map(
        refused.fields.map(({ field, code }) => [
          field,
          customFieldMessage(typeOf(field) ?? "TEXT", code),
        ]),
      );
      setEdits((current) =>
        mapEdits(current, ({ value }, key) => ({ value, error: messages.get(key) })),
      );
    }
  };

  return (
    <section aria-labelledby="task-custom-fields" className="flex flex-col gap-3">
      <h3 id="task-custom-fields" className={SECTION_LABEL}>
        {t("tasks.panel.customFields")}
      </h3>
      <div className="overflow-hidden rounded-xl border border-border">
        {shown.map((field) => {
          const Row = people.some((person) => person.field.id === field.key)
            ? PersonField
            : EditableField;
          return (
            <Row
              key={field.key}
              field={field}
              recordId={task.id}
              saved={saved[field.key] ?? null}
              draft={draftOf(field.key)?.value}
              error={draftOf(field.key)?.error}
              disabled={saving}
              readOnly={!editable.has(field.key)}
              onEdit={(value) => edit({ ...edits, [field.key]: { value } })}
              onRevert={() => {
                const rest = { ...edits };
                delete rest[field.key];
                edit(rest);
              }}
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
          failureMessage={error ? t("records.edit.failed") : null}
          onCancel={cancel}
          onSave={() => void save()}
        />
      )}
      <DiscardChangesDialog
        open={blocker.status === "blocked"}
        count={changed.length}
        name={task.title}
        onDiscard={cancel}
        onKeepEditing={() => blocker.reset?.()}
      />
    </section>
  );
}

/** The unsaved fields: each new value, and why the last save refused it until it changes. */
type Edits = Partial<Record<string, { value: string; error?: string }>>;

function mapEdits(
  edits: Edits,
  map: (edit: { value: string; error?: string }, key: string) => { value: string; error?: string },
): Edits {
  return Object.fromEntries(
    Object.entries(edits).flatMap(([key, edit]) => (edit ? [[key, map(edit, key)]] : [])),
  );
}

type SaveError = UpdateTaskFieldsMutation["tasks"]["updateFields"]["error"];
