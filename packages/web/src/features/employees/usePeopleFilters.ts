import { useQuery } from "@apollo/client/react";
import {
  isAvailable,
  type FilterChip,
  type FilterField,
  type FilterKind,
} from "@getbroccoli/web-sdk/ui";

import {
  LocationPickerDocument,
  PeopleCustomFieldsDocument,
  PeopleDepartmentsDocument,
  type CustomFieldType,
  type PeopleCustomFieldsQuery,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { departmentColours, type DepartmentColour, type NamedDepartment } from "./departmentColour";

/** Loads the fields People offers and leaves unavailable chips out of the list request. */
export function usePeopleFilters(chips: readonly FilterChip[]) {
  const customFields = useQuery(PeopleCustomFieldsDocument);
  const departments = useQuery(PeopleDepartmentsDocument);
  const locations = useQuery(LocationPickerDocument);
  const departmentColourById = departmentColours(departments.data?.departments ?? []);
  const fields = peopleFilterFields(
    departments.data?.departments,
    locations.data?.locations,
    customFields.data?.customFields,
    departmentColourById,
  );
  const filter = chips.filter((chip) => isAvailable(chip, fields));
  const required = [
    ...(chips.some(({ field }) => field === "department") ? [departments] : []),
    ...(chips.some(({ field }) => field === "location") ? [locations] : []),
    ...(chips.some(({ field }) => field.includes(".")) ? [customFields] : []),
  ].filter(({ data }) => !data);
  const waitingForFilters = required.some(({ loading }) => loading);
  const failed = required.filter(({ error }) => error);
  return {
    customFields,
    departments,
    departmentColourById,
    fields,
    filter,
    waitingForFilters,
    filterError: failed[0]?.error,
    retryFilters: () => {
      for (const query of failed) void query.refetch().catch(() => undefined);
    },
  };
}

const CUSTOM_KINDS: Partial<Record<CustomFieldType, FilterKind>> = {
  TEXT: "text",
  NUMBER: "number",
  DATE: "date",
  BOOLEAN: "boolean",
  CHOICE: "choice",
  PERSON: "person",
};

/** The built-ins and all readable custom fields with an operator the list supports. */
function peopleFilterFields(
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
