import { useCache, useQuery } from "@broccoli/web-sdk/data";

import { CustomFieldPersonDocument } from "@/__generated__/graphql";

import { cachedEmployeeName } from "./cache";

/** A person a custom field holds, by name once loaded, as the person's panel shows them. */
export function CustomFieldPersonName({ id }: { id: string }) {
  const cachedName = cachedEmployeeName(useCache(), id);
  // shortcut: one read per person the page names who isn't cached, such as someone on another
  // page; read them in one query when lists show person columns widely.
  const { data } = useQuery(CustomFieldPersonDocument, { variables: { id }, skip: !!cachedName });
  const person = data?.employee;
  return cachedName ?? (person ? `${person.firstName} ${person.lastName}` : id);
}
