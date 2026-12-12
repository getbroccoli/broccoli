import { type ComponentRenderProps, useBoundProp } from "@json-render/react";
import { cn } from "@getbroccoli/web-sdk/ui";
import { type FocusEvent, use, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { type PersonOption, personName } from "@/features/employees";
import { t } from "@/i18n";

import type { ListField } from "./listField";
import { changedFieldsOf } from "./changedFieldsOf";
import { DiscardPrompt } from "./DiscardPrompt";
import { fieldErrorText } from "./fieldErrorText";
import { FieldSaveNote } from "./FieldSaveNote";
import { InDialog } from "./inDialog";
import { PageCall, type PageFieldError, PageFieldWrite } from "./pageCall";
import { PageSide } from "./pageSide";
import { PageTitle } from "./pageTitle";
import { idOf } from "./idOf";
import { RecordFormField, type FormValue } from "./RecordFormField";
import { RecordUnavailable } from "./RecordUnavailable";
import { SaveButtons } from "./SaveButtons";
import { TitleInput } from "./TitleInput";
import { useButtonSave } from "./useButtonSave";
import { useFieldErrors } from "./useFieldErrors";
import { useFieldSave } from "./useFieldSave";
import { usePageRecord } from "./usePageRecord";

/** Each field's value, as the form writes it into its state. */
type FormValues = Record<string, FormValue>;

type Props = {
  recordType: string;
  recordId?: unknown;
  fields: string[];
  state?: FormValues;
  save?: "as_you_go" | "on_button";
  hints?: Record<string, string>;
};

/**
 * Inputs for a record's fields, showing its values: the first change writes every field to
 * `<state>`, the record's values with the change, and saves nothing, as a step's action does. Until
 * then `<state>` stays empty, so a page shows Save only after a deliberate change. With its
 * `change` event bound, it saves each change as you go: each committed change, or Markdown when
 * focus leaves it, writes the field and gives `change`, whose call the field follows on its own;
 * a `saveField` binding saves any number of fields, a `call` binding holds one.
 * With save "on_button" on a page, Save writes every field and gives `save`; inside a Dialog, its
 * Buttons save instead. Where the page names this form's field as its title, a form outside a
 * Dialog edits it in the page's heading instead of the body; in the side slot the fields read as
 * label and value rows.
 */
export function RecordFormPart({ element, bindings, on }: ComponentRenderProps<Props>) {
  const { recordType, recordId, fields, state, save: saveMode, hints } = element.props;
  const [form, setForm] = useBoundProp<FormValues | undefined>(state, bindings?.state);
  // The draft's newest form, so a save that lands drops only the field it saved.
  const draft = useRef(form);
  const pageTitle = use(PageTitle);
  const inSide = use(PageSide);
  const change = on("change");
  const asYouGo = change.bound && saveMode !== "on_button";
  // The app page's saveField handler reads the field it saves from here while `change` runs.
  const fieldWriteRef = use(PageFieldWrite);
  const changeBinding = element.on?.change;
  const savesField = (Array.isArray(changeBinding) ? changeBinding : [changeBinding]).some(
    (binding) => binding?.action === "saveField",
  );
  const inDialog = use(InDialog);
  const withButtons = saveMode === "on_button" && !inDialog;
  const fieldSave = useFieldSave();
  const buttonSave = useButtonSave({ fields, setForm, saveEvent: on("save") });
  const pageErrors = use(PageCall).fieldErrors;
  const { errorOf, markChanged } = useFieldErrors(
    withButtons ? buttonSave.fieldErrors : pageErrors,
  );
  const id = idOf(recordId);
  // Blank only for a form the page declares without a record, never one whose binding is unset.
  const blankWithoutId = !Object.hasOwn(element.props, "recordId");
  const record = usePageRecord(recordType, id, fields, { blankWithoutId });
  // Names of the people picked here, which the record's own labels do not hold.
  const [picked, setPicked] = useState<ReadonlyMap<string, PersonOption>>(new Map());
  // Per form, so two forms on a page with a field of the same name keep their labels apart.
  const formId = useId();
  // Counts Undo and Cancel, so editors start again with the record's values.
  const [resets, setResets] = useState(0);
  useLayoutEffect(() => {
    // Picks belong to the record they were made for: another record starts with none, before it paints.
    return () => setForm(undefined);
  }, [id, setForm]);
  useEffect(() => {
    draft.current = form;
  }, [form]);
  // A blank form's state holds the defaults it shows, so a create action gets them without an edit.
  const defaults = blankWithoutId && record.status === "ready" ? record.values : {};
  const seed = form === undefined && Object.keys(defaults).length > 0;
  useEffect(() => {
    if (seed && record.status === "ready") setForm(startValuesOf(record, fields));
  }, [seed, record, fields, setForm]);
  if (record.status !== "ready") return <RecordUnavailable record={record} />;
  const start = startValuesOf(record, fields);
  // The draft holds only the fields the person changed, so a saved field shows the record's own value again.
  const values = form === undefined ? start : { ...start, ...form };
  const changed = changedFieldsOf(start, values).length > 0;
  const locked = asYouGo ? fieldSave.saving : buttonSave.saving;
  const personOf = (id: string) => picked.get(id) ?? record.labels.people.get(id);
  const nameOf = (id: string) => {
    const person = personOf(id);
    if (person) return personName(person);
    return t(
      record.labels.peopleLoading ? "processes.form.nameLoading" : "processes.form.nameUnknown",
    );
  };
  const describe = (field: ListField) => (error: PageFieldError) =>
    fieldErrorText(error, { choice: field.kind === "CHOICE", value: values[field.name] ?? null });
  // The page draws this text field as its title, so the form leaves it out; a dialog's form keeps it.
  const titleField = inDialog
    ? undefined
    : record.fields.find((field) => field.name === pageTitle?.field && field.kind === "TEXT");
  // A saved field shows the record's text again, so a draft never writes over a newer value. Only
  // the title names the record in its address, so only its change may move the page.
  const saveAsYouGo = (field: ListField, value: FormValue | undefined) => {
    fieldWriteRef.current =
      savesField && id ? { recordType, recordId: id, field: field.name, value } : null;
    try {
      fieldSave.start(
        field.name,
        () => change.emit(),
        field === titleField ? { from: start[field.name], to: value } : undefined,
        describe(field),
        // The saved field follows the record again; another field keeps its draft, refused or not.
        () => setForm(withoutField(draft.current, field.name)),
      );
    } finally {
      fieldWriteRef.current = null;
    }
  };
  const edit = (field: ListField, value: FormValue) => {
    markChanged(field.name);
    // A form that saves as you go drafts only the fields it changed, so a save keeps the others.
    setForm(asYouGo ? { ...form, [field.name]: value } : { ...values, [field.name]: value });
    // Markdown saves once focus leaves it, not on each key.
    if (asYouGo && field.kind !== "MARKDOWN") saveAsYouGo(field, value);
  };
  const undo = (field: ListField) => {
    setForm(withoutField(form, field.name));
    setResets((count) => count + 1);
    fieldSave.undo(field.name);
  };
  const cancel = () => {
    buttonSave.cancel();
    setResets((count) => count + 1);
  };
  /** Saves Markdown as you go once focus leaves its field with text the record does not hold. */
  const leave = (field: ListField) => (event: FocusEvent<HTMLElement>) => {
    if (field.kind !== "MARKDOWN" || event.currentTarget.contains(event.relatedTarget)) return;
    // A save on its way, or the record's own text, needs no save.
    if (
      fieldSave.saveOf(field.name).status === "saving" ||
      values[field.name] === start[field.name]
    )
      return;
    saveAsYouGo(field, values[field.name]);
  };
  const errorTextOf = (field: ListField) => {
    const save = fieldSave.saveOf(field.name);
    if (asYouGo && save.status === "refused") return save.reason;
    const error = errorOf(field.name);
    return error && describe(field)(error);
  };
  return (
    <div className={cn("grid gap-4", inSide && SIDE_ROW_CLASSES)}>
      {titleField &&
        pageTitle?.host &&
        createPortal(
          <TitleInput
            value={textOf(values[titleField.name])}
            error={errorTextOf(titleField)}
            editable={record.canUpdate}
            disabled={locked}
            save={
              asYouGo
                ? { state: fieldSave.saveOf(titleField.name), onUndo: () => undo(titleField) }
                : undefined
            }
            onChange={(value) => edit(titleField, value)}
          />,
          pageTitle.host,
        )}
      {record.fields
        .filter((field) => field !== titleField)
        .map((field) => (
          <div
            key={`${id}-${field.name}`}
            className="min-w-0"
            onBlur={asYouGo ? leave(field) : undefined}
          >
            <RecordFormField
              // Undo and Cancel start a new editor, as Markdown keeps its own text.
              key={resets}
              id={`${formId}-${field.name}`}
              field={field}
              value={values[field.name] ?? null}
              error={errorTextOf(field)}
              hint={hints?.[field.name]}
              shown={nameOf}
              personOf={personOf}
              disabled={(asYouGo || withButtons) && (!record.canUpdate || locked)}
              onChange={(value) => edit(field, value)}
              onPersonPicked={(person) =>
                setPicked((names) => new Map(names).set(person.id, person))
              }
            />
            {asYouGo && (
              <FieldSaveNote save={fieldSave.saveOf(field.name)} onUndo={() => undo(field)} />
            )}
          </div>
        ))}
      {withButtons && record.canUpdate && (
        <>
          <SaveButtons
            reason={buttonSave.reason}
            changed={changed}
            saving={buttonSave.saving}
            onSave={() => buttonSave.save(values)}
            onCancel={cancel}
          />
          {/* Saving moves freely, as a save's `then` may open another page. */}
          <DiscardPrompt unsaved={changed && !buttonSave.saving} />
        </>
      )}
    </div>
  );
}

/**
 * Side rows: each field's label in a fixed column with its value beside it, and its error and save
 * note under the value. A Markdown field keeps its stacked shape, and a flag its box beside its label.
 */
const SIDE_ROW_CLASSES = [
  "gap-3",
  "[&>div>div.grid:not(:has([data-slot=checkbox]))]:grid-cols-[8rem_minmax(0,1fr)]",
  "[&>div>div.grid:not(:has([data-slot=checkbox]))]:items-baseline",
  "[&>div>div.grid:not(:has([data-slot=checkbox]))]:gap-x-3",
  "[&>div>div.grid:not(:has([data-slot=checkbox]))>*:first-child]:text-muted-foreground",
  "[&>div>div.grid:not(:has([data-slot=checkbox]))>*:not(:first-child)]:col-start-2",
  "[&>div>div.grid:has([data-slot=checkbox])_label]:text-muted-foreground",
  "[&>div:has(>div.grid:not(:has([data-slot=checkbox])))>[aria-live]]:pl-[calc(8rem_+_0.75rem)]",
].join(" ");

/** Each field's value as the record holds it, in the shape the form writes. */
function startValuesOf(
  record: { fields: readonly ListField[]; values: Record<string, unknown> },
  fields: readonly string[],
): FormValues {
  return Object.fromEntries(
    fields.map((name) => [
      name,
      startOf(
        record.fields.find((each) => each.name === name),
        record.values[name],
      ),
    ]),
  );
}

/** A field's starting value in the form, in the shape its kind stores. */
function startOf(field: ListField | undefined, value: unknown): FormValue {
  if (field?.kind === "MARKDOWN") return textOf(value);
  if (field?.kind === "BOOLEAN") return value === true;
  if (field?.kind === "NUMBER") return typeof value === "number" ? value : null;
  if (field?.kind === "PEOPLE") return memberIdsOf(value);
  return idOf(value);
}

/** The draft without one field, so that field follows the record's value again. */
function withoutField(form: FormValues | undefined, name: string): FormValues | undefined {
  const rest = { ...form };
  delete rest[name];
  return Object.keys(rest).length > 0 ? rest : undefined;
}

/** A people field's stored ids, or none when the record holds anything else. */
function memberIdsOf(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
}

/** A Markdown field's text, or empty when the record holds none. */
function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}
