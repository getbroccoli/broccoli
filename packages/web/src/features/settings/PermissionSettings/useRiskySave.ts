import { type FormEvent, useState } from "react";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";

import type { PermissionProfile } from "../cache";
import { changedGrantsOf, gridGrants } from "./profileDraft";
import type { ProfileGrant, Ticks } from "./profileGrid";
import { type ProfileAccess, profileRisks, type RiskLabel, riskLabel } from "./profileRisks";

type Props = {
  /** The profile as loaded; null for a new one. */
  profile: PermissionProfile | null;
  objects: PermissionSettingsQuery["permissionProfiles"]["objects"];
  ticks: Record<string, Ticks>;
  extraGrants: readonly ProfileGrant[];
  /** The Allowed draft's operations, as loaded and as edited. */
  operations: { saved: readonly string[]; allowed: readonly string[] };
  /** Saves the draft; says whether it saved. */
  save: () => Promise<boolean>;
  /** Closes the editor once saved. */
  finish: () => void;
};

/**
 * Asks before saving what the draft gains, listing each gain; Cancel keeps the draft and writes
 * nothing, while a confirmed save runs as it does today.
 */
export function useRiskySave({
  profile,
  objects,
  ticks,
  extraGrants,
  operations,
  save,
  finish,
}: Props) {
  const [lines, setLines] = useState<RiskLabel[] | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const risks = riskyLinesOf(profile, objects, ticks, extraGrants, operations);
    if (risks.length === 0) {
      await saveAndFinish();
      return;
    }
    setLines(risks);
  };

  async function saveAndFinish() {
    if (await save()) finish();
  }

  return {
    /** The gains to confirm, or null when no save is waiting. */
    lines,
    submit,
    // The dialog closes first, so a refused save shows under the form as it does today.
    confirm: () => {
      setLines(null);
      void saveAndFinish();
    },
    cancel: () => setLines(null),
  };
}

/** The words of what a save gains, from the loaded profile and the draft. */
function riskyLinesOf(
  profile: PermissionProfile | null,
  objects: PermissionSettingsQuery["permissionProfiles"]["objects"],
  ticks: Record<string, Ticks>,
  extraGrants: readonly ProfileGrant[],
  operations: Props["operations"],
): RiskLabel[] {
  const loaded: ProfileAccess = {
    grants: gridGrants(profile?.grants ?? null),
    operations: operations.saved,
  };
  const draft: ProfileAccess = {
    grants:
      changedGrantsOf(objects, ticks, profile, extraGrants) ??
      gridGrants(profile?.grants ?? null),
    operations: operations.allowed,
  };
  return profileRisks(loaded, draft).map((risk) => riskLabel(risk, objects));
}
