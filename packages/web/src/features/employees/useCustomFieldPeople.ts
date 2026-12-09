import { useQuery } from "@getbroccoli/web-sdk/data";

import { CustomFieldPeopleDocument } from "@/__generated__/graphql";

/**
 * Loads the names of the people custom fields hold in one query, so a panel or a list page calls it
 * once for all its person values. Cached names show at once and a person renamed meanwhile shows
 * by their new name; someone the viewer may not see stays unnamed. Whether names are loading.
 */
export function useCustomFieldPeople(ids: readonly (string | null | undefined)[]): boolean {
  const asked = [...new Set(ids.filter((id): id is string => Boolean(id)))].sort();
  // shortcut: names at most MAX_PEOPLE people at once; page the ids when a list shows more people.
  return useQuery(CustomFieldPeopleDocument, {
    variables: { ids: asked.slice(0, MAX_PEOPLE) },
    skip: asked.length === 0,
    fetchPolicy: "cache-and-network",
  }).loading;
}

/** The most employees the API reads by id in one request. */
const MAX_PEOPLE = 1_000;
