const OWNER_LAST_NAME = "Owner";
const MAX_NAME_PART_LENGTH = 100;
const EMAIL_LOCAL_PART_SEPARATORS = /[._-]+/;

/** The owner's employee name: what they gave, else their user's name, else their email's local part. */
export function ownerNameFrom({
  given,
  userName,
  email,
}: {
  given: { firstName?: string | null; lastName?: string | null } | null;
  userName: string | null;
  email: string;
}): { firstName: string; lastName: string } {
  const givenFirstName = given?.firstName?.trim();
  const givenLastName = given?.lastName?.trim();
  if (givenFirstName && givenLastName) {
    return nameFromParts([givenFirstName, givenLastName]);
  }
  const userParts = userName?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (userParts.length > 0) {
    return nameFromParts(userParts);
  }
  const localPart = email.split("@")[0] ?? "";
  return nameFromParts(
    localPart.split(EMAIL_LOCAL_PART_SEPARATORS).filter(Boolean).map(capitalise),
  );
}

/** The first part is the first name and the rest, or "Owner", the last name. */
function nameFromParts(parts: readonly string[]): { firstName: string; lastName: string } {
  const [firstName = "", ...rest] = parts;
  return {
    firstName: namePart(firstName),
    lastName: namePart(rest.join(" ") || OWNER_LAST_NAME),
  };
}

function namePart(part: string): string {
  return part.trim().slice(0, MAX_NAME_PART_LENGTH);
}

function capitalise(part: string): string {
  const lower = part.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}
