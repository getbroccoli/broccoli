import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { Button, Sheet, SheetContent } from "@getbroccoli/web-sdk/ui";

import {
  type CustomFieldRecordsQuery,
  type PermissionSettingsQuery,
} from "@/__generated__/graphql";
import { DiscardChangesDialog } from "@/features/employees";
import { t } from "@/i18n";

import type { PermissionProfile } from "../cache";
import type { SensitiveFieldChoice } from "../PermissionSettings/sensitiveFieldChoice";
import { useUnsavedChanges } from "../useUnsavedChanges";
import { DeleteCustomField } from "./DeleteCustomField";
import {
  canSaveNew,
  type CustomFieldDraft,
  customFieldDraftOf,
  customFieldUpdateInput,
  NEW_CUSTOM_FIELD_DRAFT,
  sameDraft,
  sameProfileChoices,
} from "./customFieldDraft";
import { type CustomFieldRecord, fieldTypeName, recordCopy } from "./customFieldDisplay";
import { FieldDrawerHeader } from "./FieldDrawerHeader";
import { CustomFieldForm } from "./CustomFieldForm";
import {
  footerErrorMessage,
  labelErrorMessage,
  optionsErrorMessage,
  type CustomFieldSaveError,
} from "./saveFailure";
import {
  profileViewsObject,
  sensitiveChoicesOf,
  sensitiveFieldProfiles,
} from "./sensitiveFieldProfiles";
import { useFieldSave } from "./useFieldSave";

/** Full screen on a phone, as the other Settings drawers are. */
export const CUSTOM_FIELD_SHEET =
  "max-md:inset-0 max-md:w-full max-md:rounded-none max-md:border-0";

type Props = {
  record: CustomFieldRecord;
  /** Null: a new field. */
  field: CustomFieldRecordsQuery["customFieldRecords"][number]["fields"][number] | null;
  /** Whether the caller may make the field sensitive and choose its profiles. */
  canManageSensitive: boolean;
  profiles: readonly PermissionProfile[];
  objects: PermissionSettingsQuery["permissionProfiles"]["objects"];
  refetchSettings: () => Promise<PermissionSettingsQuery["permissionProfiles"] | null>;
  onClose: () => void;
};

/** A Settings field to add or change, in its drawer. */
export function CustomFieldEditor({
  record,
  field: saved,
  canManageSensitive,
  profiles,
  objects,
  refetchSettings,
  onClose,
}: Props) {
  const offered = record.permissionObject === null ? [] : sensitiveFieldProfiles(profiles);
  const [savedProfiles] = useState<Record<string, SensitiveFieldChoice>>(() =>
    saved && record.permissionObject !== null
      ? sensitiveChoicesOf(offered, objects, record.permissionObject, saved.id)
      : {},
  );
  const [draft, setDraft] = useState<CustomFieldDraft>(() =>
    saved ? customFieldDraftOf(saved, savedProfiles) : NEW_CUSTOM_FIELD_DRAFT,
  );
  const {
    save: saveField,
    forgetProfiles,
    busy,
    fieldError,
    fieldFailure,
    profileMessage,
  } = useFieldSave({
    record,
    field: saved,
    draft,
    savedProfiles,
    profiles: offered,
    objects,
    refetchSettings,
  });
  const changes = saved
    ? Number(customFieldUpdateInput(saved, draft) !== null) +
      Number(!sameProfileChoices(draft.profiles, savedProfiles))
    : sameDraft(draft, NEW_CUSTOM_FIELD_DRAFT)
      ? 0
      : 1;
  const { blocker, finish } = useUnsavedChanges(changes, onClose);
  const copy = recordCopy(record.recordType);
  const label = draft.label.trim();
  const conflict = conflictMessage(fieldError);
  // A conflict on a field made inactive names the process that starts on it.
  const activeError = !draft.active ? conflict : null;
  const saveLine = !saved && label !== "" && copy.saveLine ? t(copy.saveLine, { label }) : null;
  const sameLabel = saved && label !== "" ? otherFieldWithLabel(record, saved.id, label) : null;
  const sensitiveProfiles =
    record.permissionObject === null
      ? []
      : offered.map((profile) => ({
          key: profile.key,
          label: profile.label,
          choice: draft.profiles[profile.key] ?? NO_CHOICE,
          viewsRecords: profileViewsObject(profile, objects, record.permissionObject!),
        }));
  // A save in flight keeps the drawer open, so its refusal still shows.
  const close = () => !busy && onClose();

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!(await saveField())) return;
    toast(t(saved ? "settings.customFields.saved" : "settings.customFields.added", { label }));
    finish();
  };

  const changeProfile = (key: string, choice: SensitiveFieldChoice) =>
    setDraft((current) => ({
      ...current,
      profiles: { ...current.profiles, [key]: choice },
    }));

  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent aria-describedby={undefined} className={CUSTOM_FIELD_SHEET}>
        <form onSubmit={(event) => void save(event)} className="flex min-h-0 flex-1 flex-col">
          <FieldDrawerHeader
            type={saved?.type ?? draft.type}
            title={saved ? draft.label.trim() || saved.label : t("settings.customFields.newTitle")}
            subline={
              saved && copy.sublineSettings
                ? t(copy.sublineSettings, { type: fieldTypeName(saved.type) })
                : null
            }
            closeLabel={t("settings.customFields.close")}
            onClose={close}
          />

          <div className="subtle-scrollbar flex flex-1 flex-col gap-7 overflow-y-auto px-6 py-6">
            {!saved && copy.note && (
              <p className="rounded-xl bg-muted px-3.5 py-3 text-sm text-muted-foreground">
                {t("settings.customFields.noteBefore")}{" "}
                <strong className="font-semibold text-foreground">{record.label}</strong>{" "}
                {t(copy.note)}
              </p>
            )}
            <CustomFieldForm
              record={record}
              draft={draft}
              onChange={setDraft}
              saved={saved !== null}
              disabled={busy}
              labelError={labelErrorMessage(fieldError, {
                label,
                record: record.label.toLowerCase(),
              })}
              labelNote={
                sameLabel
                  ? t("settings.customFields.otherLabel", {
                      label: sameLabel,
                      record: record.label.toLowerCase(),
                    })
                  : null
              }
              optionsError={optionsErrorMessage(fieldError, {
                label,
                record: record.label,
              })}
              activeError={activeError}
              canManageSensitive={canManageSensitive}
              sensitiveProfiles={sensitiveProfiles}
              onProfileChange={changeProfile}
            />
            {!activeError && (
              <FooterRefusal
                error={fieldError}
                failure={fieldFailure}
                label={label}
                record={record.label}
              />
            )}
            {profileMessage && (
              <p role="alert" className="text-sm text-destructive">
                {profileMessage}
              </p>
            )}
          </div>

          <footer className="flex flex-wrap items-center gap-3 border-t border-border px-6 py-3 max-md:sticky max-md:bottom-0 max-md:bg-background">
            {saved ? (
              <DeleteCustomField
                field={saved}
                disabled={busy}
                beforeDelete={() => forgetProfiles(saved.id)}
                onDone={finish}
              />
            ) : (
              <p className="min-w-0 flex-[1_1_16rem] text-sm text-muted-foreground">{saveLine}</p>
            )}
            <div className="ml-auto flex gap-3">
              <Button type="button" variant="outline" disabled={busy} onClick={close}>
                {t("settings.customFields.cancel")}
              </Button>
              <Button type="submit" disabled={busy || (saved ? changes === 0 : !canSaveNew(draft))}>
                {t("settings.customFields.save")}
              </Button>
            </div>
          </footer>
        </form>
        <DiscardChangesDialog
          open={blocker.status === "blocked"}
          count={changes}
          name={saved?.label ?? t("settings.customFields.newTitle")}
          onDiscard={() => blocker.proceed?.()}
          onKeepEditing={() => blocker.reset?.()}
        />
      </SheetContent>
    </Sheet>
  );
}

type RefusalProps = {
  error: CustomFieldSaveError | null;
  failure: unknown;
  label: string;
  record: string;
};

/** The message for a refusal that names no field, or for a failed request. */
function FooterRefusal({ error, failure, label, record }: RefusalProps) {
  const message = footerErrorMessage(error, failure, { label, record });
  return message ? (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  ) : null;
}

/** Another active field on the record with this label, ignoring case and spaces around it. */
function otherFieldWithLabel(
  record: CustomFieldRecord,
  fieldId: string,
  label: string,
): string | null {
  const taken = [
    ...record.fields.filter(({ id, active }) => id !== fieldId && active),
    ...record.builtInFields,
  ].find(({ label: other }) => other.trim().toLowerCase() === label.toLowerCase());
  return taken?.label ?? null;
}

function conflictMessage(error: CustomFieldSaveError | null): string | null {
  return error?.__typename === "ConflictError" ? (error.message ?? null) : null;
}

/** The choice a profile holds before an admin ticks it. */
const NO_CHOICE: SensitiveFieldChoice = { view: false, edit: false };
