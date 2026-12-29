import { useViewer } from "@getbroccoli/web-sdk/people";

import { personName, usePayPeople } from "./Management/payPeople";

/** Whose expense or claim this is, as "Nina Patel · " in a subtitle; nothing on the reader's own. */
export function ExpenseOwner({ employeeId }: { employeeId: string }) {
  const own = useViewer().employee?.id === employeeId;
  const { people } = usePayPeople([own ? null : employeeId]);
  const name = personName(people.get(employeeId));
  return name && `${name} · `;
}
