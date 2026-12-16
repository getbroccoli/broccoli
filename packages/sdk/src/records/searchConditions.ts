import { ilike, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import { containsPattern, or } from "../db";
import type { FieldDescription } from "./recordTypeRegistration";

/** One condition per search word: the word appears in the title or a searchable field. */
export function searchConditionsOf(
  source: {
    title: AnyPgColumn;
    titleField?: string;
    fields: readonly FieldDescription[];
    columns: Readonly<Record<string, AnyPgColumn>>;
  },
  search: string | undefined,
): SQL[] {
  const words = search?.trim().split(/\s+/u).filter(Boolean) ?? [];
  if (words.length === 0) return [];
  const searchable = source.fields.filter(({ searchable }) => searchable);
  const titleField = source.titleField ?? source.title.name;
  const columns = searchable.flatMap(({ name }) => {
    if (name === titleField) return [];
    const column = source.columns[name];
    if (column) return [column];
    throw new Error(`Searchable field ${name} has no column in the list source.`);
  });
  return words.map((word) => {
    const pattern = containsPattern(word);
    return or(ilike(source.title, pattern), ...columns.map((column) => ilike(column, pattern)))!;
  });
}
