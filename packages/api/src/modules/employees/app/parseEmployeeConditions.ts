import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";

import { type CustomField, descriptionOfField } from "../../../core/customFields";
import {
  MAX_RECORD_PORT_FILTER_VALUES,
  parseRecordListArgs,
  type RecordFieldFilterInput,
} from "../../../core/records";
import { departmentRepository, type EmployeeCondition, locationRepository } from "../db";
import { BUILT_IN_FIELDS } from "./employeeRecordType";

/** Checks built-in and custom field filters against the fields and options the list offers. */
export async function parseEmployeeConditions(
  orm: Orm,
  filter: readonly RecordFieldFilterInput[],
  customFields: readonly CustomField[],
  employeeId: string | null,
): Promise<EmployeeCondition[]> {
  if (filter.length === 0) return [];
  const canonicalFilters = filter.map(canonicalChoiceIds);
  const [departments, locations] = await Promise.all([
    choiceOptions(canonicalFilters, "department", (ids) =>
      departmentRepository(orm).findByIds(ids),
    ),
    choiceOptions(canonicalFilters, "location", (ids) => locationRepository(orm).findByIds(ids)),
  ]);
  const options = { department: departments, location: locations };
  const fields = [
    ...BUILT_IN_FIELDS.filter(({ name }) => isBuiltInEmployeeFilter(name)).map((field) => ({
      ...field,
      filterable: true,
      ...(field.kind === "choice" && { options: options[field.name as keyof typeof options] }),
    })),
    ...customFields.map(descriptionOfField),
  ];
  const { filter: conditions = [] } = parseRecordListArgs(
    fields,
    { filter: canonicalFilters },
    {
      employeeId,
      canonicalId: () => null,
    },
  );
  return conditions.map((condition) => ({
    ...condition,
    kind: fields.find(({ name }) => name === condition.field)!.kind,
  }));
}

const FILTERABLE_FIELDS = new Set(["department", "location", "jobTitle", "startDate", "manager"]);

/** Whether the list offers this filter without a custom field definition. */
export function isBuiltInEmployeeFilter(field: string): boolean {
  return FILTERABLE_FIELDS.has(field);
}

function canonicalChoiceIds(filter: RecordFieldFilterInput): RecordFieldFilterInput {
  if (filter.field !== "department" && filter.field !== "location") return filter;
  const canonicalId = (value: unknown) =>
    typeof value === "string" ? (parseUuid(value) ?? value) : value;
  const canonicalList = (values: readonly unknown[] | null | undefined) =>
    values && values.length <= MAX_RECORD_PORT_FILTER_VALUES ? values.map(canonicalId) : values;
  const { equalsJson, inJson, notInJson } = filter;
  return {
    ...filter,
    equalsJson: canonicalId(equalsJson),
    inJson: canonicalList(inJson),
    notInJson: canonicalList(notInJson),
  };
}

async function choiceOptions(
  filters: readonly RecordFieldFilterInput[],
  field: string,
  findByIds: (ids: readonly string[]) => Promise<{ id: string; name: string }[]>,
) {
  const ids = filters
    .filter(
      ({ field: name, inJson, notInJson }) =>
        name === field &&
        (inJson?.length ?? 0) <= MAX_RECORD_PORT_FILTER_VALUES &&
        (notInJson?.length ?? 0) <= MAX_RECORD_PORT_FILTER_VALUES,
    )
    .flatMap(({ equalsJson, inJson, notInJson }) => [
      equalsJson,
      ...(inJson ?? []),
      ...(notInJson ?? []),
    ])
    .flatMap((value) => (typeof value === "string" ? (parseUuid(value) ?? []) : []));
  return ids.length
    ? (await findByIds([...new Set(ids)])).map(({ id, name }) => ({ id, label: name }))
    : [];
}
