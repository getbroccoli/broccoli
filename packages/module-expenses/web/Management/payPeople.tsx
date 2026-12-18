import { useQuery } from "@getbroccoli/web-sdk/data";
import { useMemo } from "react";

import { PayPeopleDocument } from "../__generated__/graphql";
import { shownBankAccount } from "../payText";

/** A person as the pay list shows them: their name, photo and bank details. */
export type PayPerson = {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  /** Sort code and account number, or null when none are saved. */
  bank: string | null;
};

/** The people among these ids the caller may read, and whether that read has settled. */
export type PayPeopleRead = {
  people: Map<string, PayPerson>;
  /** False while the name query is still in flight. */
  namesReady: boolean;
};

/** The people these pay rows name. */
export function usePayPeople(ids: readonly (string | null | undefined)[]): PayPeopleRead {
  const unique = [...new Set(ids.filter((id): id is string => !!id))].sort();
  const skipped = unique.length === 0;
  const { data, loading } = useQuery(PayPeopleDocument, {
    variables: { ids: unique },
    skip: skipped,
  });
  const people = useMemo(() => {
    const named = new Map<string, PayPerson>();
    for (const person of data?.employeesByIds ?? []) {
      const account = person.bankDetails?.account;
      named.set(person.id, {
        id: person.id,
        firstName: person.firstName,
        lastName: person.lastName,
        avatarUrl: person.avatarUrl ?? null,
        bank: account ? shownBankAccount(account.sortCode, account.accountNumber) : null,
      });
    }
    return named;
  }, [data]);
  return { people, namesReady: skipped || !loading };
}

/** "Aisha Begum", or nothing while the person is still loading. */
export function personName(person: PayPerson | undefined): string {
  return person ? `${person.firstName} ${person.lastName}` : "";
}

/**
 * The employee heading of a To pay group once names have loaded.
 * Nothing while they are loading, and nothing when this person was not returned.
 */
export function toPayGroupLabel(
  person: PayPerson | undefined,
  namesReady: boolean,
): string | undefined {
  if (!namesReady) return undefined;
  return personName(person) || undefined;
}
