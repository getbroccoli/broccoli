import { parseUuid } from "@getbroccoli/sdk";
import type { Orm } from "@getbroccoli/sdk/db";

import { type CustomField, descriptionOfField } from "../../../core/customFields";
import { parseRecordListArgs, type RecordFieldFilterInput } from "../../../core/records";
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
  const [departments, locations] = await Promise.all([
    choiceOptions(filter, "department", departmentRepository(orm).findByIds),
    choiceOptions(filter, "location", locationRepository(orm).findByIds),
  ]);
  const options = { department: departments, location: locations };
  const fields = [
    ...BUILT_IN_FIELDS.filter(({ name }) => FILTERABLE_FIELDS.has(name)).map((field) => ({
      ...field,
      filterable: true,
      ...(field.kind === "choice" && { options: options[field.name as keyof typeof options] }),
    })),
    ...customFields.map(descriptionOfField),
  ];
  const { filter: conditions = [] } = parseRecordListArgs(
    fields,
    { filter },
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

async function choiceOptions(
  filters: readonly RecordFieldFilterInput[],
  field: string,
  findByIds: (ids: readonly string[]) => Promise<{ id: string; name: string }[]>,
) {
  const ids = filters
    .filter((condition) => condition.field === field)
    .flatMap(({ equalsJson, inJson }) => [equalsJson, ...(inJson ?? [])])
    .flatMap((value) => (typeof value === "string" ? (parseUuid(value) ?? []) : []));
  return ids.length ? (await findByIds(ids)).map(({ id, name }) => ({ id, label: name })) : [];
}
