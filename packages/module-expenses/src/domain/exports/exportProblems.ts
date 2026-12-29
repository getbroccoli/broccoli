import type { RecordExportProblem } from "@getbroccoli/sdk/records";

import { nameList } from "../nameList";
import type { ExportClaim, ExportClaimStatus } from "./exportClaim";

/** Why a claim in this status can't go in a file, after one claim's title and after a count. */
const REFUSED = {
  submitted: ["is still waiting for approval.", "are still waiting for approval."],
  withdrawn: ["was withdrawn.", "were withdrawn."],
  closed: ["is closed with nothing to pay.", "are closed with nothing to pay."],
  paid: ["is already paid.", "are already paid."],
} as const satisfies Partial<Record<ExportClaimStatus, readonly [one: string, many: string]>>;

/** The approved claims a file can hold, and why the others stop it. */
export function usableClaims(
  claims: readonly ExportClaim[],
  takes: { paid: boolean; currency: string },
): { usable: ExportClaim[]; problems: RecordExportProblem[] } {
  const { paid, ...unapproved } = REFUSED;
  const refused = Object.entries(takes.paid ? unapproved : { ...unapproved, paid });
  const approved = claims.filter(({ status }) => refused.every(([refusal]) => refusal !== status));
  const foreign = approved.filter(({ currency }) => currency !== takes.currency);
  return {
    usable: approved.filter(({ currency }) => currency === takes.currency),
    problems: [
      ...refused.flatMap(([refusal, words]) =>
        claimsProblem(
          claims.filter(({ status }) => status === refusal),
          words,
        ),
      ),
      ...claimsProblem(foreign, [
        `is not in ${takes.currency}, the only currency this file takes.`,
        `are not in ${takes.currency}, the only currency this file takes.`,
      ]),
    ],
  };
}

/** Stops the file until these claims are left out; nothing for no claims. */
function claimsProblem(
  claims: readonly ExportClaim[],
  [one, many]: readonly [one: string, many: string],
): RecordExportProblem[] {
  const [first, ...rest] = claims;
  if (!first) return [];
  return [
    {
      message: rest.length === 0 ? `“${first.title}” ${one}` : `${claims.length} claims ${many}`,
      recordIds: claims.map(({ id }) => id),
      blocks: true,
    },
  ];
}

/** Says which names lack a value the file leaves empty, such as "Travel has no ledger code."; none for no names. */
export function missingValue(
  names: Iterable<string>,
  value: string,
  fix: (many: boolean) => string,
): RecordExportProblem[] {
  const unique = [...new Set(names)];
  if (unique.length === 0) return [];
  const many = unique.length > 1;
  return [
    {
      message: `${nameList(unique, "conjunction")} ${many ? "have" : "has"} no ${value}. ${fix(many)}, or download anyway.`,
      blocks: false,
    },
  ];
}

/** Where to add a value people hold, after "Oliver Bennett has no supplier code." */
export function onTheirPeoplePage(many: boolean): string {
  return many ? "Add them on their People pages" : "Add it on their People page";
}

/** Where to add a value the company sets, after "Travel has no ledger code." */
export function inSettings(page: string): (many: boolean) => string {
  return (many) => `Add ${many ? "them" : "it"} in Settings › ${page}`;
}
