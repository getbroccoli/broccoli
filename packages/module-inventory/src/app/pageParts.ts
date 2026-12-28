/** The page catalog the inventory pages were written for: a tab of another page came in 0.1.88. */
export const CATALOG = "^0.1.88";

/** A Button that opens the dialog whose `open` state is `statePath`, for whoever may add `recordType`. */
export function openDialogButton(label: string, recordType: string, statePath: string) {
  return {
    type: "Button",
    props: { label, icon: "Plus", requires: { recordType, access: "create" } },
    on: { press: { action: "setState", params: { statePath, value: true } } },
    children: [],
  };
}

/**
 * A Delete button for `record` and the dialog it opens, whose own Delete calls `action` and goes
 * back to the inventory: elements `delete` and `deleteDialog`.
 */
export function deleteWithDialog(options: {
  record: { recordType: string; recordId: unknown };
  title: string;
  text: string;
  action: string;
  values: Record<string, unknown>;
  /** The record state the button shows in, the same as the action's; always shown without it. */
  shownWhen?: { recordType: string; recordId: unknown; field: string; values: readonly string[] };
}) {
  return {
    delete: {
      type: "Button",
      props: {
        label: "Delete",
        icon: "Trash",
        variant: "destructive",
        requires: { ...options.record, access: "delete" },
        shownWhen: options.shownWhen,
      },
      on: { press: { action: "setState", params: { statePath: "/dialog/delete", value: true } } },
      children: [],
    },
    deleteDialog: {
      type: "Dialog",
      props: { title: options.title, open: { $bindState: "/dialog/delete" } },
      slots: { actions: ["deleteConfirmed"] },
      children: ["deleteText"],
    },
    deleteText: { type: "Text", props: { text: options.text }, children: [] },
    deleteConfirmed: {
      type: "Button",
      props: { label: "Delete", variant: "destructive" },
      on: {
        press: {
          action: "call",
          params: {
            name: options.action,
            values: options.values,
            then: { navigate: { page: "/inventory" } },
          },
        },
      },
      children: [],
    },
  };
}

/**
 * A dialog with a blank form of `fields` written to `/form/<key>`; Save calls `action` with the
 * form and opens the new record's page, whose param `param` takes the result's `id`.
 */
export function newRecordDialog(options: NewRecordDialogOptions) {
  const form = `/form/${options.key}`;
  return {
    [`${options.key}Dialog`]: {
      type: "Dialog",
      props: {
        title: options.title,
        open: { $bindState: `/dialog/${options.key}` },
        form: { $bindState: form },
      },
      slots: { actions: [`${options.key}Save`] },
      children: [`${options.key}Form`],
    },
    [`${options.key}Form`]: {
      type: "RecordForm",
      props: {
        recordType: options.recordType,
        fields: options.fields,
        state: { $bindState: form },
        ...(options.hints ? { hints: options.hints } : {}),
      },
      children: [],
    },
    [`${options.key}Save`]: saveNewRecordButton(options, form),
  };
}

interface NewRecordDialogOptions {
  key: string;
  title: string;
  recordType: string;
  fields: string[];
  hints?: Record<string, string>;
  action: string;
  page: string;
  param: string;
}

function saveNewRecordButton(
  { fields, action, page, param }: NewRecordDialogOptions,
  form: string,
) {
  const values = Object.fromEntries(fields.map((field) => [field, { $state: `${form}/${field}` }]));
  return {
    type: "Button",
    props: { label: "Save", variant: "primary" },
    on: {
      press: {
        action: "call",
        params: {
          name: action,
          values,
          then: {
            navigate: { page, params: { [param]: { $result: "id" } } },
          },
        },
      },
    },
    children: [],
  };
}
