import { changedFieldsOf } from "./changedFieldsOf";
import type { ListField } from "./listField";
import type { FormValue } from "./RecordFormField";

type FormValues = Record<string, FormValue>;

type Form = {
  fields: readonly ListField[];
  /** The record's values. */
  start: FormValues;
  draft: () => FormValues | undefined;
  save: (field: ListField, value: FormValue) => void;
  /** Lets a field follow the record again. */
  putBack: (field: ListField) => void;
};

/** What a form that saves as you go does with Markdown text, which it saves only once focus leaves. */
export function typedText({ fields, start, draft, save, putBack }: Form) {
  const saveTyped = (field: ListField) => {
    const value = draft()?.[field.name];
    if (value === undefined) return;
    // Text typed back to the record's own must not stay in the draft and hide a newer value.
    if (value === start[field.name]) putBack(field);
    else save(field, value);
  };
  return {
    saveTyped,
    saveAllTyped: () => fields.filter(({ kind }) => kind === "MARKDOWN").forEach(saveTyped),
    unsaved: () => changedFieldsOf(start, { ...start, ...draft() }).length > 0,
  };
}
