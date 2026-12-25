import { useQuery } from "@getbroccoli/web-sdk/data";
import { type ReactNode, useMemo } from "react";

import { PayPeopleDocument } from "../__generated__/graphql";
import { t } from "../i18n";
import { shownBankAccount } from "../payText";
import { loadFailedNotice } from "../tableNotes";

/** A person as the pay list shows them: their name, photo and bank details. */
export type PayPerson = {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  /** Sort code and account number, null when none are saved, undefined when the caller may not see them. */
  bank: string | null | undefined;
};

/** The people among these ids the caller may read, and whether that read has settled. */
export type PayPeopleRead = {
  people: Map<string, PayPerson>;
  /** False while the name query is still in flight. */
  namesReady: boolean;
  /** Says the names couldn’t load and offers another try, when there are none to show. */
  namesNotice: ReactNode;
};

/** The people these pay rows name. */
export function usePayPeople(ids: readonly (string | null | undefined)[]): PayPeopleRead {
  const unique = [...new Set(ids.filter((id): id is string => !!id))].sort();
  const skipped = unique.length === 0;
  const { data, previousData, loading, error, refetch } = useQuery(PayPeopleDocument, {
    variables: { ids: unique },
    skip: skipped,
  });
  // A failed refresh keeps the names already read, also when the list gained a person.
  const read = data ?? previousData;
  const people = useMemo(() => {
    const named = new Map<string, PayPerson>();
    for (const person of read?.employeesByIds ?? []) {
      named.set(person.id, {
        id: person.id,
        firstName: person.firstName,
        lastName: person.lastName,
        avatarUrl: person.avatarUrl ?? null,
        bank: payBank(person.bankDetails),
      });
    }
    return named;
  }, [read]);
  return {
    people,
    namesReady: skipped || !loading,
    namesNotice: loadFailedNotice(read ? undefined : error, refetch, t("expenses.namesFailed")),
  };
}

/** The account to pay into: null when none is saved, undefined when the caller may not see it. */
export function payBank(
  details:
    { account?: { sortCode: string; accountNumber: string } | null | undefined } | null | undefined,
): string | null | undefined {
  if (!details) return undefined;
  const { account } = details;
  return account ? shownBankAccount(account.sortCode, account.accountNumber) : null;
}

/** "Aisha Begum", or nothing while the person is still loading. */
export function personName(person: PayPerson | undefined): string {
  return person ? `${person.firstName} ${person.lastName}` : "";
}

/** The names of the colleagues who can pay a claim, without those not loaded. */
export function payerNames(
  ids: readonly string[],
  people: ReadonlyMap<string, PayPerson>,
): string[] {
  return ids.map((id) => personName(people.get(id))).filter(Boolean);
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
