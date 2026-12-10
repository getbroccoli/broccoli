import { useState } from "react";
import { PayloadFailure, useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";

import {
  CreateCustomFieldDocument,
  type CustomFieldRecordsQuery,
  type PermissionSettingsQuery,
  SavePermissionProfileDocument,
  UpdateCustomFieldDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { forgetCustomFields, type PermissionProfile, rememberProfile } from "../cache";
import { grantInputsOf, ticksOfProfile } from "../PermissionSettings/profileDraft";
import {
  type SensitiveFieldChoice,
  sensitiveFieldChoiceOf,
  withSensitiveFieldChoice,
} from "../PermissionSettings/sensitiveFieldChoice";
import {
  type CustomFieldDraft,
  customFieldCreateInput,
  customFieldUpdateInput,
  type DrawerSaveStep,
  drawerSaveSteps,
  type SavedCustomField,
} from "./customFieldDraft";
import type { CustomFieldSaveError } from "./saveFailure";

type Field = CustomFieldRecordsQuery["customFieldRecords"][number]["fields"][number];
type FieldRecord = CustomFieldRecordsQuery["customFieldRecords"][number];
type Objects = PermissionSettingsQuery["permissionProfiles"]["objects"];
type ProfileStep = Extract<DrawerSaveStep, { kind: "profile" }>;

type Props = {
  record: FieldRecord;
  /** The field the drawer opened; null for a new one. */
  field: Field | null;
  draft: CustomFieldDraft;
  /** The profile choices the drawer opened with, so a save touches only what changed. */
  savedProfiles: Record<string, SensitiveFieldChoice>;
  profiles: readonly PermissionProfile[];
  objects: Objects;
  /** Reads the permission settings again, so a new field is in the catalog its grants are built from. */
  refetchSettings: () => Promise<PermissionSettingsQuery["permissionProfiles"] | null>;
};

/**
 * Saves the drawer's field and profile choices in the order that keeps a partial failure on the
 * safe side, then updates the cached profiles. Says whether everything saved.
 */
export function useFieldSave({
  record,
  field,
  draft,
  savedProfiles,
  profiles,
  objects,
  refetchSettings,
}: Props) {
  const cache = useCache();
  // A new field the server already holds becomes one to change, so a retry after a profile
  // failure never adds it twice.
  const [stored, setStored] = useState<SavedCustomField | null>(field);
  const [createField, creation] = usePayloadMutation(CreateCustomFieldDocument);
  const [updateField, update] = usePayloadMutation(UpdateCustomFieldDocument);
  const [saveProfile, profileSave] = usePayloadMutation(SavePermissionProfileDocument, {
    update: (cache, { data }) => {
      const saved = data?.permissions.saveProfile.profile;
      if (saved) rememberProfile(cache, saved);
    },
  });
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const fieldMutation = stored ? update : creation;
  const busy = running || fieldMutation.loading || profileSave.loading;

  const steps = {
    async run(): Promise<boolean> {
      const ordered = drawerSaveSteps(
        stored ? { field: stored, profiles: savedProfiles } : null,
        draft,
      );
      let fieldId = stored?.id ?? null;
      let catalog = objects;
      for (const [index, step] of ordered.entries()) {
        if (step.kind === "field") {
          const saved = await steps.field();
          if (!saved) return false;
          setStored(saved);
          fieldId = saved.id;
          forgetCustomFields(cache);
          // A later profile save needs the field in the catalog its grants are built from.
          if (ordered.slice(index + 1).some((one) => one.kind === "profile")) {
            try {
              catalog = (await refetchSettings())?.objects ?? catalog;
            } catch (failure) {
              return steps.failed(failure, ordered, index + 1);
            }
          }
          continue;
        }
        try {
          await steps.choice(step, fieldId, catalog);
        } catch (failure) {
          return steps.failed(failure, ordered, index);
        }
      }
      return true;
    },

    /** The field as saved, or null when the server refused it and its own message shows. */
    async field(): Promise<SavedCustomField | null> {
      try {
        return await steps.store(stored);
      } catch {
        return null;
      }
    },

    async store(before: SavedCustomField | null): Promise<SavedCustomField | null> {
      if (before) {
        const input = customFieldUpdateInput(before, draft);
        if (input === null) return before;
        return (await updateField({ variables: { input } })).field ?? null;
      }
      const payload = await createField({
        variables: { input: customFieldCreateInput(record.recordType, draft) },
      });
      return payload.field ?? null;
    },

    /** One profile's choice, saved with the same grants it held on every other object. */
    async choice(step: ProfileStep, fieldId: string | null, catalog: Objects): Promise<void> {
      const profile = profiles.find(({ key }) => key === step.key);
      const object = record.permissionObject;
      if (!profile || fieldId === null || object === null) return;
      const ticks = ticksOfProfile(profile, catalog);
      const granted = {
        ...ticks,
        [object]: withSensitiveFieldChoice(ticks[object] ?? {}, fieldId, step.choice),
      };
      const grants = grantInputsOf(catalog, granted, profile);
      if (!grants) return;
      await saveProfile({
        variables: {
          input: {
            key: profile.key,
            updatedAt: profile.updatedAt,
            label: profile.label,
            description: profile.builtIn ? null : profile.description,
            grants,
          },
        },
      });
    },

    /** Names the profiles still to save, or asks to reopen when one changed while editing. */
    failed(failure: unknown, ordered: DrawerSaveStep[], from: number): false {
      const unsaved = ordered
        .slice(from)
        .flatMap((step) => (step.kind === "profile" ? [steps.labelOf(step.key)] : []));
      setProfileMessage(
        conflictOf(failure)
          ? t("settings.customFields.sensitiveReopen")
          : t("settings.customFields.sensitiveNotSaved", { profiles: unsaved.join(", ") }),
      );
      return false;
    },

    labelOf(key: string): string {
      return profiles.find((profile) => profile.key === key)?.label ?? key;
    },

    /** Takes the field off every profile that names it, for a delete; a message says why not. */
    async forget(fieldId: string): Promise<string | null> {
      const object = record.permissionObject;
      if (object === null) return null;
      for (const profile of profiles) {
        const held = sensitiveFieldChoiceOf(
          ticksOfProfile(profile, objects)[object] ?? {},
          fieldId,
        );
        if (!held.view && !held.edit) continue;
        try {
          await steps.choice(
            { kind: "profile", key: profile.key, choice: NO_CHOICE },
            fieldId,
            objects,
          );
        } catch (failure) {
          return conflictOf(failure)
            ? t("settings.customFields.sensitiveReopen")
            : t("settings.customFields.sensitiveNotSaved", { profiles: profile.label });
        }
      }
      return null;
    },
  };

  async function save(): Promise<boolean> {
    if (running) return false;
    setRunning(true);
    setProfileMessage(null);
    try {
      return await steps.run();
    } finally {
      setRunning(false);
    }
  }

  return {
    save,
    forgetProfiles: (fieldId: string) => steps.forget(fieldId),
    busy,
    fieldError: fieldMutation.payloadError as CustomFieldSaveError | null,
    fieldFailure: fieldMutation.error,
    profileMessage,
  };
}

/** No profile ticks a field it is losing. */
const NO_CHOICE: SensitiveFieldChoice = { view: false, edit: false };

/** Whether the profile changed before this save, so the drawer must read it again. */
function conflictOf(failure: unknown): boolean {
  if (!(failure instanceof PayloadFailure)) return false;
  return (failure.payloadError as CustomFieldSaveError).__typename === "ConflictError";
}
