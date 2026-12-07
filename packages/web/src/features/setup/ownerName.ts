import type { SetupOwnerNameInput } from "@/__generated__/graphql";

/** Whether the owner gave at least one part of their name. */
export function ownerNameGiven(value: SetupOwnerNameInput): boolean {
  return (value.firstName ?? "").trim() + (value.lastName ?? "").trim() !== "";
}

/** The ring's initials: the typed names, else the first letters of the email's parts. */
export function ownerNameForRing(value: SetupOwnerNameInput, email: string): SetupOwnerNameInput {
  const firstName = (value.firstName ?? "").trim();
  const lastName = (value.lastName ?? "").trim();
  if (firstName !== "" || lastName !== "") {
    return { firstName, lastName };
  }
  const [first = "", second = ""] = (email.split("@")[0] ?? "")
    .split(EMAIL_LOCAL_PART_SEPARATORS)
    .filter(Boolean);
  return { firstName: initialOf(first), lastName: initialOf(second) };
}

const EMAIL_LOCAL_PART_SEPARATORS = /[._-]+/;

function initialOf(part: string): string {
  return (part.charAt(0) ?? "").toUpperCase();
}
