import { MAX_LIST_FILTERS } from "@getbroccoli/web-sdk/pages";
import { fieldFilterOf, filterChipSchema, type FilterChip } from "@getbroccoli/web-sdk/ui";
import { z } from "zod";

import type { EmployeeOrderField, EmployeesQueryVariables } from "@/__generated__/graphql";
import { listSearchSchema } from "@/lib/listPage";

const PAGE_SIZE = 50;

const ORDER_FIELDS = {
  name: "NAME",
  email: "EMAIL",
  startDate: "START_DATE",
} as const satisfies Record<string, EmployeeOrderField>;

const SORT_KEYS = ["name", "email", "startDate"] as const;
/** A built-in sort key, which every employee list offers. */
export type SortKey = (typeof SORT_KEYS)[number];

/** The search params of a list of employees, such as the directory or the import review. */
export const employeeListSearch = listSearchSchema(SORT_KEYS);

/**
 * People's search params, which may also sort by a custom field's id and narrow by field;
 * custom field ids hold a dot (`<module>.<name>`) and built-in sort keys don't.
 */
export const peopleListSearch = employeeListSearch.extend({
  sort: z
    .union([z.enum(SORT_KEYS), z.string().includes(".")])
    .default("name")
    .catch("name"),
  filter: z
    .array(z.unknown())
    .default([])
    .catch([])
    .transform((chips) =>
      chips
        .flatMap((chip) => {
          const parsed = filterChipSchema.safeParse(chip);
          return parsed.success ? [parsed.data] : [];
        })
        .slice(0, MAX_LIST_FILTERS),
    ),
  /** People's one grouping, "department"; a string, as the app's other lists share the key. */
  group: z.string().optional().catch(undefined),
  /** The ids of the groups the viewer folded. */
  folded: z.array(z.string()).optional().catch(undefined),
});

export type EmployeeListSearch = z.infer<typeof peopleListSearch>;

/** People's sort: a built-in sort key or a custom field's id. */
export type PeopleSortKey = EmployeeListSearch["sort"];

/** Whether the list sorts by a custom field. */
export function isCustomSort(sort: PeopleSortKey): boolean {
  return !Object.hasOwn(ORDER_FIELDS, sort);
}

/** The defaults, left out of the URL. */
export const DEFAULT_EMPLOYEE_LIST_SEARCH = { sort: "name", dir: "asc" } as const;

/** The variables of an employee list query: the same `first`, `after`, `orderBy` and `filter` everywhere. */
export function toEmployeeListVariables({
  q,
  sort,
  dir,
  after,
  filter = [],
}: Omit<EmployeeListSearch, "filter" | "group" | "folded"> & { filter?: readonly FilterChip[] }) {
  const fields = filter.flatMap((chip) => fieldFilterOf(chip) ?? []);
  return {
    first: PAGE_SIZE,
    orderBy: {
      direction: dir === "asc" ? "ASC" : "DESC",
      ...(isCustomSort(sort)
        ? { field: "CUSTOM_FIELD", customFieldId: sort }
        : { field: ORDER_FIELDS[sort as keyof typeof ORDER_FIELDS] }),
    },
    ...(after && { after }),
    ...((q || fields.length > 0) && {
      filter: { ...(q && { search: q }), ...(fields.length > 0 && { fields }) },
    }),
  } satisfies EmployeesQueryVariables;
}
