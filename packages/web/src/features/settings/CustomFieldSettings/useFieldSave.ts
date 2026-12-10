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
  restoreSteps,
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
          if (!saved) return steps.undoProfiles(ordered, index);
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

    /** Puts the profiles an ordered save already saved back, so a refused field step changes none. */
    async undoProfiles(ordered: DrawerSaveStep[], fieldIndex: number): Promise<false> {
      const done = ordered.slice(0, fieldIndex);
      if (done.some((step) => step.kind === "profile")) {
        await steps.restore(done, stored?.id ?? null);
      }
      return false;
    },

    /**
     * Saves the choices the profiles held when the drawer opened, last saved first. It reads the
     * profiles again so it sends their new version, and the drawer then shows what they hold.
     */
    async restore(done: readonly DrawerSaveStep[], fieldId: string | null): Promise<void> {
      if (fieldId === null) return;
      let fresh: { profiles: readonly PermissionProfile[]; objects: Objects };
      try {
        fresh = (await refetchSettings()) ?? { profiles, objects };
      } catch {
        return;
      }
      for (const step of restoreSteps(done, savedProfiles)) {
        if (step.kind !== "profile") continue;
        const profile = fresh.profiles.find(({ key }) => key === step.key);
        // A restore that itself fails leaves fewer profiles naming the field, the safe side.
        if (profile) {
          await steps
            .saveChoice(profile, step.choice, fieldId, fresh.objects)
            .catch(() => undefined);
        }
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

    /** One profile's choice; a profile the drawer no longer lists sends nothing. */
    async choice(step: ProfileStep, fieldId: string | null, catalog: Objects): Promise<void> {
      const profile = profiles.find(({ key }) => key === step.key);
      if (!profile) throw new NothingSent(steps.labelOf(step.key));
      await steps.saveChoice(profile, step.choice, fieldId, catalog);
    },

    /** Saves the profile's choice with the same grants it held on every other object. */
    async saveChoice(
      profile: PermissionProfile,
      choice: SensitiveFieldChoice,
      fieldId: string | null,
      catalog: Objects,
    ): Promise<void> {
      const object = record.permissionObject;
      if (fieldId === null || object === null) return;
      const ticks = ticksOfProfile(profile, catalog);
      const granted = {
        ...ticks,
        [object]: withSensitiveFieldChoice(ticks[object] ?? {}, fieldId, choice),
      };
      const grants = grantInputsOf(catalog, granted, profile);
      if (!grants) throw new NothingSent(profile.label);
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
      const fieldSaved = ordered.slice(0, from).some((step) => step.kind === "field");
      setProfileMessage(steps.refusal(failure, unsaved.join(", "), fieldSaved));
      return false;
    },

    /** What the drawer says about a refused profile step and the profiles it left unsaved. */
    refusal(failure: unknown, unsaved: string, fieldSaved: boolean): string {
      if (failure instanceof NothingSent) {
        return t("settings.customFields.sensitiveInactiveStep", { profile: failure.profile });
      }
      if (conflictOf(failure)) return t("settings.customFields.sensitiveReopen");
      return fieldSaved
        ? t("settings.customFields.sensitiveNotSaved", { profiles: unsaved })
        : t("settings.customFields.sensitiveNothingSaved", { profiles: unsaved });
    },

    labelOf(key: string): string {
      return profiles.find((profile) => profile.key === key)?.label ?? key;
    },

    /** Takes the field off every profile that names it, and says how to put them back if a delete is refused. */
    async forget(
      fieldId: string,
    ): Promise<{ refusal: string | null; restore: () => Promise<void> }> {
      const object = record.permissionObject;
      const done: DrawerSaveStep[] = [];
      const restore = () => steps.restore(done, fieldId);
      if (object === null) return { refusal: null, restore };
      for (const profile of profiles) {
        const held = sensitiveFieldChoiceOf(
          ticksOfProfile(profile, objects)[object] ?? {},
          fieldId,
        );
        if (!held.view && !held.edit) continue;
        const step = { kind: "profile" as const, key: profile.key, choice: NO_CHOICE };
        try {
          await steps.choice(step, fieldId, objects);
          done.push(step);
        } catch (failure) {
          return { refusal: steps.refusal(failure, profile.label, false), restore };
        }
      }
      return { refusal: null, restore };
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

/** A profile step that would send nothing, with the profile the drawer names. */
class NothingSent extends Error {
  constructor(readonly profile: string) {
    super(`No change to send for profile ${profile}`);
  }
}

/** Whether the profile changed before this save, so the drawer must read it again. */
function conflictOf(failure: unknown): boolean {
  if (!(failure instanceof PayloadFailure)) return false;
  return (failure.payloadError as CustomFieldSaveError).__typename === "ConflictError";
}
