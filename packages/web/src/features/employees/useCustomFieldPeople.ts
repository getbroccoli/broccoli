import { useMemo } from "react";
import { useCache, useQuery } from "@broccoli/web-sdk/data";

import { CustomFieldPeopleDocument } from "@/__generated__/graphql";

import { cachedEmployeeName } from "./cache";

/**
 * The names of the people custom fields hold, by id: those the cache lacks load with one query,
 * so a panel or a list page calls it once for all its person values. Null while loading or for
 * someone the viewer may not see.
 */
export function useCustomFieldPeople(
  ids: readonly (string | null | undefined)[],
): (id: string) => string | null {
  const cache = useCache();
  const asked = [...new Set(ids.filter((id): id is string => Boolean(id)))].sort().join(",");
  // Decided once per set of ids, so a person the viewer may not see, never cached, is asked for once.
  const missing = useMemo(
    () => asked.split(",").filter((id) => id && cachedEmployeeName(cache, id) === null),
    [asked, cache],
  );
  // shortcut: names at most MAX_PEOPLE people at once; page the ids when a list shows more people it has not loaded.
  useQuery(CustomFieldPeopleDocument, {
    variables: { ids: missing.slice(0, MAX_PEOPLE) },
    skip: missing.length === 0,
  });
  return (id) => cachedEmployeeName(cache, id);
}

/** The most employees the API reads by id in one request. */
const MAX_PEOPLE = 1_000;
