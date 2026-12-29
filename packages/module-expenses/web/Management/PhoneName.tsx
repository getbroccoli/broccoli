import { personName, type PayPerson } from "./payPeople";

type Props = { person: PayPerson | undefined };

/** A row's employee under its title on a phone, where the employee column is hidden. */
export function PhoneName({ person }: Props) {
  if (!person) return null;
  return <span className="text-xs text-muted-foreground sm:hidden">{personName(person)}</span>;
}
