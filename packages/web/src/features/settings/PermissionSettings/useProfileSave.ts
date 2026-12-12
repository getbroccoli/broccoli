import { useState } from "react";
import { toast } from "sonner";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";

import {
  CreatePermissionProfileDocument,
  type PermissionSettingsQuery,
  RecordHistoryDocument,
  SavePermissionProfileDocument,
} from "@/__generated__/graphql";
import { forgetSession } from "@/apollo";
import { t } from "@/i18n";

import { type PermissionProfile, rememberProfile } from "../cache";
import { grantInputsOf } from "./profileDraft";
import { profileFailure } from "./profileFailure";
import type { Ticks } from "./profileGrid";

type Props = {
  /** The profile as loaded; null for a new one. */
  profile: PermissionProfile | null;
  objects: PermissionSettingsQuery["permissionProfiles"]["objects"];
  /** The operations to replace the profile's own; undefined when the draft keeps the stored ones. */
  operations: string[] | undefined;
  label: string;
  description: string;
  ticks: Record<string, Ticks>;
};

/**
 * Saves a profile in one request: a new one is created with its grants, an existing one saved, and
 * every save writes the payload into the cached list. Says whether it saved; a refusal shows as
 * `failure`.
 */
export function useProfileSave({ profile, objects, operations, label, description, ticks }: Props) {
  // The profile just created; the loaded one stays a prop, so a change to its holders shows.
  const [justCreated, setJustCreated] = useState<PermissionProfile | null>(null);
  const stored = justCreated ?? profile;
  const [createProfile, creating] = usePayloadMutation(CreatePermissionProfileDocument, {
    update: (cache, { data }) => {
      const created = data?.permissions.createProfile.profile;
      if (created) rememberProfile(cache, created);
    },
  });
  const [saveProfile, saving] = usePayloadMutation(SavePermissionProfileDocument, {
    update: (cache, { data }) => {
      const saved = data?.permissions.saveProfile.profile;
      if (saved) rememberProfile(cache, saved);
      // The caller may hold this profile, so their own operations may have changed.
      forgetSession();
    },
    // The editor's own history is open below it, and its save line is already in the server's answer.
    refetch: [RecordHistoryDocument],
  });
  const busy = creating.loading || saving.loading;
  const failed = stored ? saving : creating;
  const failure = profileFailure(failed.payloadError, failed.error, label);

  const save = async (): Promise<boolean> => {
    if (busy) return false;
    try {
      return stored ? await saveExisting(stored) : await saveNew();
    } catch {
      // The refusal shows under the form.
      return false;
    }
  };

  // A built-in keeps code's name and has no description; only its grants and operations are the editor's.
  const draft = () => ({
    label: profile?.builtIn ? profile.label : label.trim(),
    description: profile?.builtIn ? null : description.trim() || null,
    grants: grantInputsOf(objects, ticks, profile),
    operations,
  });

  async function saveExisting(profile: PermissionProfile): Promise<boolean> {
    const saved = await saveProfile({
      variables: { input: { key: profile.key, updatedAt: profile.updatedAt, ...draft() } },
    });
    if (!saved.profile) return false;
    toast(t("settings.permissions.saved", { name: saved.profile.label }));
    return true;
  }

  async function saveNew(): Promise<boolean> {
    const created = await createProfile({ variables: { input: draft() } });
    if (!created.profile) return false;
    setJustCreated(created.profile);
    toast(t("settings.permissions.added", { name: created.profile.label }));
    return true;
  }

  return { stored, busy, failure, save };
}
