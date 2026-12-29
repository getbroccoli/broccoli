import { type SQL, sql } from "drizzle-orm";

import { recordHistory } from "./recordHistoryTable";

/**
 * Keeps the lines that change at least one of `changingAnyOf` and none of `changingNoneOf`; absent
 * lists keep every line. A name ending in `*` matches every field that starts with the rest. A
 * change to a field among `ignoring`, such as one the caller may not read, matches neither.
 */
export interface HistoryFieldFilter {
  changingAnyOf?: readonly string[];
  changingNoneOf?: readonly string[];
  ignoring?: readonly string[];
}

/** Leaves lines out in the query, so a page never comes up short. */
export interface HistoryLineLimits {
  /** Leaves out every line that gives one of `fields` a value not among `values`. */
  only?: { fields: readonly string[]; values: readonly string[] };
  /** Leaves out every line that changes only these fields, by the record they are hidden on. */
  omitted?: ReadonlyMap<string, readonly string[]>;
}

// The query builder cannot look inside a jsonb array (RULE67); every name is a parameter.
export function changesAnyOf(fields: readonly string[], ignoring: readonly string[]): SQL {
  if (fields.length === 0) return sql`false`;
  const matches = fields.map((field) =>
    field.endsWith("*")
      ? sql`starts_with(change ->> 'field', ${field.slice(0, -1)})`
      : sql`change ->> 'field' = ${field}`,
  );
  const ignored =
    ignoring.length > 0
      ? sql` and change ->> 'field' not in (${sql.join(
          ignoring.map((field) => sql`${field}`),
          sql`, `,
        )})`
      : sql``;
  return sql`exists (select 1 from jsonb_array_elements(${recordHistory.changes}) as change where (${sql.join(matches, sql` or `)})${ignored})`;
}

/** Whether a line gives one of the fields a value outside the list; an absent value counts as none. */
export function holdsOtherValue({ fields, values }: NonNullable<HistoryLineLimits["only"]>): SQL {
  const listed = sql`${sql.param([...values])}::text[]`;
  return sql`exists (select 1 from jsonb_array_elements(${recordHistory.changes}) as change where change ->> 'field' = any(${sql.param([...fields])}::text[]) and (change ->> 'oldValue' <> all(${listed}) or change ->> 'newValue' <> all(${listed})))`;
}

/** Whether a line changes something, and only fields among those omitted on its record. */
export function changesOnlyOmitted(omitted: NonNullable<HistoryLineLimits["omitted"]>): SQL {
  const fields = sql`${JSON.stringify(Object.fromEntries(omitted))}::jsonb -> ${recordHistory.recordId}`;
  return sql`(${recordHistory.changes} <> '[]' and not exists (select 1 from jsonb_array_elements(${recordHistory.changes}) as change where not coalesce(${fields} ? (change ->> 'field'), false)))`;
}
