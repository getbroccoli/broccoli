/** The page catalog the inventory pages were written for: sub-menus, icons and Note came in 0.1.50. */
export const CATALOG = "^0.1.50";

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
 * A dialog with a blank form of `fields` written to `/form/<key>`; Save calls `action` with the
 * form and opens the new record's page, whose param `param` takes the result's `id`.
 */
export function newRecordDialog(options: {
  key: string;
  title: string;
  recordType: string;
  fields: string[];
  hints?: Record<string, string>;
  action: string;
  page: string;
  param: string;
}) {
  const form = `/form/${options.key}`;
  const values = Object.fromEntries(
    options.fields.map((field) => [field, { $state: `${form}/${field}` }]),
  );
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
    [`${options.key}Save`]: {
      type: "Button",
      props: { label: "Save", variant: "primary" },
      on: {
        press: {
          action: "call",
          params: {
            name: options.action,
            values,
            then: {
              navigate: { page: options.page, params: { [options.param]: { $result: "id" } } },
            },
          },
        },
      },
      children: [],
    },
  };
}
