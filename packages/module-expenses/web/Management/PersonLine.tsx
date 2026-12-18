import { Avatar } from "@getbroccoli/web-sdk/people";

import { personName, type PayPerson } from "./payPeople";

type Props = { person: PayPerson | undefined };

/** A small photo and a name, as an approver or an employee in a list. */
export function PersonLine({ person }: Props) {
  if (!person) return null;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar
        url={person.avatarUrl}
        firstName={person.firstName}
        lastName={person.lastName}
        className="size-6 text-[10px]"
      />
      <span className="truncate">{personName(person)}</span>
    </span>
  );
}
