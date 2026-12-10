import { ApplicationError, invalidInput } from "@getbroccoli/sdk";

import type { CustomField } from "../domain";
import type { CustomFieldRecord, DefinitionDraft } from "./customFieldDefinitions";

/**
 * Refuses sending sensitive on a record type whose fields no profile's grant can name. Unlike the
 * declaration check, a record port hides its fields, so Settings refuses sensitive there too.
 */
export function refuseSensitiveWithoutPermissionObject(
  record: CustomFieldRecord,
  sendsSensitive: boolean,
): void {
  if (sendsSensitive && record.permissionObject === null) {
    throw invalidInput([{ field: "sensitive", code: "not_allowed" }]);
  }
}

/**
 * Refuses this change of `sensitive` while a value, a process or a profile's stored grant makes it
 * unsafe: turning it on hands it to some profile only when one still names it, and turning it off
 * must not leave such a name behind.
 */
export async function refuseSensitiveChange(
  draft: DefinitionDraft,
  before: CustomField,
  after: CustomField,
): Promise<void> {
  if (before.sensitive === after.sensitive) return;
  const naming = await draft.profilesNaming(after);
  if (after.sensitive) {
    const [processKey] = await draft.processesUsing(after);
    if (processKey) {
      throw new ApplicationError(
        "CONFLICT",
        `Process ${processKey} uses this field, so it can't be sensitive.`,
      );
    }
    refuseNamed(naming);
    return;
  }
  if (await draft.holdsValue(after)) {
    throw new ApplicationError(
      "CONFLICT",
      "Records or their history hold values of this field, so it stays sensitive.",
    );
  }
  refuseNamed(naming);
}

/** Refuses removing a field a profile names, so a later field with the same id inherits no grant. */
export async function refuseNamedField(draft: DefinitionDraft, field: CustomField): Promise<void> {
  refuseNamed(await draft.profilesNaming(field));
}

/** Refuses while a profile's stored grant names the field as sensitive. */
function refuseNamed(naming: readonly { key: string; label: string }[]): void {
  const [profile] = naming;
  if (!profile) return;
  throw new ApplicationError(
    "CONFLICT",
    `Profile ${profile.label} still names this field. Untick it under Who sees it first.`,
  );
}
