import { PayloadFailure } from "@getbroccoli/web-sdk/data";

import {
  type ChangePermissionProfilesMutation,
  type EmployeeProfileSkipReason,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

type Person = { firstName: string; lastName: string };

type Skip = {
  employee: Person;
  reason: EmployeeProfileSkipReason;
};

type ChangePayload = ChangePermissionProfilesMutation["employees"]["changePermissionProfiles"];

/**
 * The toast after giving permission profiles to the selected people: who got them, who already
 * had them, and who was left out and why.
 */
export function givePermissionsText({
  selected,
  historyLines,
  skipped,
}: {
  selected: number;
  /** One line per person whose profiles changed. */
  historyLines: readonly { id: string }[];
  skipped: readonly Skip[];
}): string {
  const given = historyLines.length;
  const alreadyHad = Math.max(selected - given - skipped.length, 0);
  const owner = namesOf(skipped, "IS_OWNER");
  const notInvited = namesOf(skipped, "NOT_INVITED_YET");
  return [
    given === 0
      ? t("people.bulk.givenNobody")
      : t("people.bulk.given", { people: peopleCount(given) }),
    alreadyHad === 0 ? undefined : t("people.bulk.alreadyHad", { people: peopleCount(alreadyHad) }),
    owner.length === 0 ? undefined : t("people.bulk.ownerKept", { names: namesList(owner) }),
    notInvited.length === 0
      ? undefined
      : t("people.bulk.notInvited", { names: namesList(notInvited) }),
  ]
    .filter((part): part is string => part !== undefined)
    .join(" ");
}

/** The message for a refused profile change: the one code the person can act on, else the fallback. */
export function profileChangeFailure(failure: unknown, fallback: string): string {
  const refused =
    failure instanceof PayloadFailure ? (failure.payloadError as ChangePayload["error"]) : null;
  const code = refused?.__typename === "InvalidInputError" ? refused.fields[0]?.code : undefined;
  return code === "not_assignable" ? t("people.bulk.notAssignable") : fallback;
}

function namesOf(skipped: readonly Skip[], reason: EmployeeProfileSkipReason): string[] {
  return skipped.filter((skip) => skip.reason === reason).map(({ employee }) => nameOf(employee));
}

function nameOf({ firstName, lastName }: Person): string {
  return `${firstName} ${lastName}`;
}

function namesList(names: readonly string[]): string {
  return names.length === 1
    ? names[0]!
    : t("people.bulk.and", { list: names.slice(0, -1).join(", "), last: names.at(-1)! });
}

function peopleCount(count: number): string {
  return count === 1 ? t("people.bulk.countOne") : t("people.bulk.count", { count: String(count) });
}
