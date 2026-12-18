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

/** The people among these ids the caller may read, by id. */
export function usePayPeople(ids: readonly (string | null | undefined)[]): Map<string, PayPerson> {
  const unique = [...new Set(ids.filter((id): id is string => !!id))].sort();
  const { data } = useQuery(PayPeopleDocument, {
    variables: { ids: unique },
    skip: unique.length === 0,
  });
  return useMemo(() => {
    const people = new Map<string, PayPerson>();
    for (const person of data?.employeesByIds ?? []) {
      const account = person.bankDetails?.account;
      people.set(person.id, {
        id: person.id,
        firstName: person.firstName,
        lastName: person.lastName,
        avatarUrl: person.avatarUrl ?? null,
        bank: account ? shownBankAccount(account.sortCode, account.accountNumber) : null,
      });
    }
    return people;
  }, [data]);
}

/** "Aisha Begum", or nothing while the person is still loading. */
export function personName(person: PayPerson | undefined): string {
  return person ? `${person.firstName} ${person.lastName}` : "";
}
