import { DecisionsError, type Decisions } from "@getbroccoli/sdk/ai";
import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";
import type { Orm } from "@getbroccoli/sdk/db";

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

/** The spreadsheet import over the example records, signed in as a new person with `profile`. */
export async function recordImporter(
  orm: Orm,
  seed: { employee: () => Promise<{ id: string }> },
  profile: string,
  decisions: Decisions = AI_OFF,
) {
  const { customFields, recordTypes, ports, grantsOf } = await assetCustomFields(orm, [SERIAL]);
  const employeeId = (await seed.employee()).id;
  const imports = recordImportService(orm, recordTypes, {
    decisions,
    setFields: customFields.setFields,
    customFieldIds: (recordType) => customFields.activeFields(recordType).map(({ id }) => id),
  });
  const owner = signedIn(orm, { employeeId, grants: grantsOf(profile) });
  return { imports, owner, employeeId, ports };
}
