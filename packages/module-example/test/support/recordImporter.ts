import { DecisionsError, type Decisions } from "@getbroccoli/sdk/ai";
import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";
import type { Orm } from "@getbroccoli/sdk/db";
import type { Grant } from "@getbroccoli/sdk/security";

import { recordImportService, signedIn } from "@getbroccoli/api/testing";
import { assetCustomFields } from "./assetCustomFields";

const AI_OFF: Decisions = {
  decide: () => Promise.reject(new DecisionsError("AI is off.", false)),
};

/** An asset custom field, so imports offer custom fields too. */
export const SERIAL: CustomFieldDeclaration = {
  id: "acme.example.serial",
  on: "acme.example.Asset",
  type: "text",
  label: "Serial number",
  position: 10,
};

/** An asset yes/no custom field, which an import must not set to no when no column holds it. */
export const INSURED: CustomFieldDeclaration = {
  id: "acme.example.insured",
  on: "acme.example.Asset",
  type: "boolean",
  label: "Insured",
  position: 20,
};

/**
 * The spreadsheet import over the example records, signed in as a new person with `profile`, or
 * each of several, plus any other `grants`; AI is off unless `decisions` answers.
 */
export async function recordImporter(
  orm: Orm,
  seed: { employee: () => Promise<{ id: string }> },
  profile: string | readonly string[],
  options: { decisions?: Decisions; grants?: readonly Grant[] } = {},
) {
  const { customFields, recordTypes, ports, grantsOf } = await assetCustomFields(orm, [
    SERIAL,
    INSURED,
  ]);
  const employeeId = (await seed.employee()).id;
  const imports = recordImportService(orm, recordTypes, {
    decisions: options.decisions ?? AI_OFF,
    setFields: customFields.setFields,
    customFieldIds: (recordType) => customFields.activeFields(recordType).map(({ id }) => id),
    customFieldErrors: customFields.errorsOf,
  });
  const grants = [...[profile].flat().flatMap(grantsOf), ...(options.grants ?? [])];
  const owner = signedIn(orm, { employeeId, grants });
  return { imports, owner, employeeId, ports, recordTypes };
}
