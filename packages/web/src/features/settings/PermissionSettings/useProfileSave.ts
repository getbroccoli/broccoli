import { useState } from "react";
import { toast } from "sonner";
import { usePayloadMutation } from "@broccoli/web-sdk/data";

import {
  CreatePermissionProfileDocument,
  type PermissionSettingsQuery,
  SavePermissionProfileDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { type PermissionProfile, rememberProfile } from "../cache";
import { grantInputsOf } from "./profileDraft";
import { profileFailure } from "./profileFailure";
import type { Ticks } from "./profileGrid";

type Props = {
  /** The profile as loaded; null for a new one. */
  profile: PermissionProfile | null;
  objects: PermissionSettingsQuery["permissionProfiles"]["objects"];
  label: string;
  description: string;
  ticks: Record<string, Ticks>;
};

/**
 * Saves a profile: a new one is created first and then gets its grants, and every save writes the
 * payload into the cached list. Says whether it saved; a refusal shows as `failure`.
 */
export function useProfileSave({ profile, objects, label, description, ticks }: Props) {
  const [stored, setStored] = useState(profile);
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
    },
  });
  const busy = creating.loading || saving.loading;
  const failed = stored ? saving : creating;
  const failure = profileFailure(failed.payloadError, failed.error);

  const save = async (): Promise<boolean> => {
    if (busy) return false;
    try {
      return stored ? await saveExisting(stored) : await saveNew();
    } catch {
      // The refusal shows under the form.
      return false;
    }
  };

  const input = (key: string, updatedAt: string) => ({
    key,
    updatedAt,
    label: label.trim(),
    description: description.trim() || null,
    grants: grantInputsOf(objects, ticks),
  });

  async function saveExisting(profile: PermissionProfile): Promise<boolean> {
    const saved = await saveProfile({
      variables: { input: input(profile.key, profile.updatedAt) },
    });
    if (!saved.profile) return false;
    toast(t("settings.permissions.saved", { name: saved.profile.label }));
    return true;
  }

  async function saveNew(): Promise<boolean> {
    const created = await createProfile({
      variables: { input: { label: label.trim(), description: description.trim() || null } },
    });
    if (!created.profile) return false;
    setStored(created.profile);
    const saved = await saveProfile({
      variables: { input: input(created.profile.key, created.profile.updatedAt) },
    });
    if (!saved.profile) return false;
    toast(t("settings.permissions.added", { name: saved.profile.label }));
    return true;
  }

  return { stored, busy, failure, save };
}
