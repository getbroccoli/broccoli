import { useQuery } from "@apollo/client/react";

import { EmployeeOptionsDocument } from "@/__generated__/graphql";

import { type PersonOption, PersonSearch, usePersonSearch } from "../PersonSearch";

type Props = {
  label: string;
  /** The people already chosen, never offered. */
  excludedIds?: readonly string[];
  /** The picked person's id; "" is none, and leaving it out says no option is the current value. */
  selectedId?: string;
  /** Called with the person, or null for none. */
  onPick: (person: PersonOption | null) => void;
  /** The none row's text; "None" unless a caller names the empty choice. */
  noneLabel?: string;
  /** Whether the search offers the empty choice; a field of several people leaves it out. */
  offersNone?: boolean;
};

/** Searches employees by name or email to pick one, or none. */
export function EmployeeSearch({
  label,
  excludedIds,
  selectedId,
  onPick,
  noneLabel,
  offersNone,
}: Props) {
  const { search, setSearch, typed, query } = usePersonSearch();
  const { data, previousData, loading, error } = useQuery(EmployeeOptionsDocument, {
    variables: { search: query || null },
    // People change while the search is open, so a repeated search asks again.
    fetchPolicy: "cache-and-network",
  });
  const people =
    (data ?? previousData)?.employees.edges
      .map(({ node }) => node)
      .filter(({ id }) => !excludedIds?.includes(id))
      .map((person) => ({ ...person, detail: person.jobTitle })) ?? [];
  return (
    <PersonSearch
      label={label}
      search={search}
      onSearchChange={setSearch}
      people={people}
      selectedId={selectedId}
      settled={query === typed && !loading && Boolean(data)}
      failed={Boolean(error)}
      onPick={onPick}
      noneLabel={noneLabel}
      offersNone={offersNone}
    />
  );
}
