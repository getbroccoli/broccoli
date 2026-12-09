import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { type MessageKey, t } from "@/i18n";

import type { RecordAction, RowFields, Scope } from "./profileGrid";

type ObjectEntry = PermissionSettingsQuery["permissionProfiles"]["objects"][number];

/** One field the catalog lists for an object. */
export type CatalogField = ObjectEntry["fields"][number];

/** The fields a "*" withholds on `self` and `managers`, as the SDK's wildcard rule does: the reporting line and the invite address. */
const WITHHELD_FIELDS: readonly string[] = ["managerId", "email"];

/** The fields a scope's field list offers: `self` and `managers` never reach the reporting line or the invite address, so neither is listed there. */
export function selectableFields(
  scope: Scope,
  fields: readonly CatalogField[],
): readonly CatalogField[] {
  return scope === "self" || scope === "managers"
    ? fields.filter((field) => !WITHHELD_FIELDS.includes(field.name))
    : fields;
}

/** Where the label of each built-in employee field lives; a custom field carries its own label from the server. */
const BUILT_IN_LABELS: Record<string, MessageKey> = {
  firstName: "people.panel.field.firstName",
  lastName: "people.panel.field.lastName",
  email: "people.panel.field.email",
  jobTitle: "people.panel.field.jobTitle",
  locationId: "people.panel.field.location",
  departmentId: "people.panel.field.department",
  startDate: "people.panel.field.startDate",
  managerId: "people.panel.field.manager",
  avatar: "settings.permissions.fields.avatar",
};

/** What the field list calls one field: the server's label for a custom field, else the built-in field's words. */
export function fieldLabel(field: CatalogField): string {
  const key = BUILT_IN_LABELS[field.name];
  if (field.label !== null) return field.label;
  return key ? t(key) : field.name;
}

/** The Fields button's words: "View only" for a row ticked no further than View, else "All fields" or "3 of 8 fields", then the sensitive fields the row reaches, such as "+ 1 sensitive". */
export function fieldsLabel(
  row: RowFields | undefined,
  fields: readonly CatalogField[],
  actions?: readonly RecordAction[],
): string {
  const ordinary = fields.filter((field) => !field.sensitive).map(({ name }) => name);
  const sensitive = new Set(fields.filter((field) => field.sensitive).map(({ name }) => name));
  const edit = row?.edit ?? "*";
  const head =
    edit === "*"
      ? t("settings.permissions.fields.all")
      : t("settings.permissions.fields.named", {
          count: String(edit.filter((name) => ordinary.includes(name)).length),
          total: String(ordinary.length),
        });
  const reached = new Set(
    [...(row?.sensitiveView ?? []), ...(row?.sensitiveEdit ?? [])].filter((name) =>
      sensitive.has(name),
    ),
  );
  if (actions !== undefined && !actions.includes("update") && reached.size === 0) {
    return t("settings.permissions.fields.viewOnly");
  }
  return reached.size > 0
    ? `${head} ${t("settings.permissions.fields.sensitive", { count: String(reached.size) })}`
    : head;
}
