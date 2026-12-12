import type { FilterField, FilterKind } from "@getbroccoli/web-sdk/ui";

import type { CustomFieldType, PeopleCustomFieldsQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import type { DepartmentColour, NamedDepartment } from "./departmentColour";

const CUSTOM_KINDS: Partial<Record<CustomFieldType, FilterKind>> = {
  TEXT: "text",
  NUMBER: "number",
  DATE: "date",
  BOOLEAN: "boolean",
  CHOICE: "choice",
  PERSON: "person",
};

/** The built-ins and all readable custom fields with an operator the list supports. */
export function peopleFilterFields(
  departments: readonly NamedDepartment[] | undefined,
  locations: readonly NamedDepartment[] | undefined,
  customFields: PeopleCustomFieldsQuery["customFields"] | undefined,
  colours: ReadonlyMap<string, DepartmentColour>,
): FilterField[] {
  return [
    ...(departments
      ? [
          {
            name: "department",
            label: t("people.column.department"),
            kind: "choice" as const,
            options: departments.map(({ id, name }) => ({
              id,
              label: name,
              className: colours.has(id) ? `rounded px-1 ${colours.get(id)!.chip}` : undefined,
            })),
          },
        ]
      : []),
    ...(locations
      ? [
          {
            name: "location",
            label: t("people.panel.field.location"),
            kind: "choice" as const,
            options: locations.map(({ id, name }) => ({ id, label: name })),
          },
        ]
      : []),
    { name: "jobTitle", label: t("people.column.jobTitle"), kind: "text" },
    { name: "startDate", label: t("people.column.startDate"), kind: "date" },
    { name: "manager", label: t("people.column.manager"), kind: "person" },
    ...(customFields ?? []).flatMap(({ id, label, type, options }) => {
      const kind = CUSTOM_KINDS[type];
      return kind ? [{ name: id, label, kind, options }] : [];
    }),
  ];
}
