import {
  CalendarBlank,
  Hash,
  ListBullets,
  Rows,
  TextT,
  ToggleLeft,
  User,
  X,
} from "@phosphor-icons/react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button, Sheet, SheetContent, SheetTitle } from "@getbroccoli/web-sdk/ui";

import {
  CreateCustomFieldDocument,
  type CustomFieldRecordsQuery,
  UpdateCustomFieldDocument,
} from "@/__generated__/graphql";
import { DiscardChangesDialog } from "@/features/employees";
import { t } from "@/i18n";

import { DeleteCustomField } from "./DeleteCustomField";
import {
  canSaveNew,
  type CustomFieldDraft,
  customFieldCreateInput,
  customFieldDraftOf,
  customFieldUpdateInput,
  NEW_CUSTOM_FIELD_DRAFT,
  sameDraft,
} from "./customFieldDraft";
import { type CustomFieldRecord, fieldTypeName, recordCopy } from "./customFieldDisplay";
import { CustomFieldForm } from "./CustomFieldForm";
import {
  footerErrorMessage,
  labelErrorMessage,
  optionsErrorMessage,
  type CustomFieldSaveError,
} from "./saveFailure";
import { forgetCustomFields } from "../cache";
import { useUnsavedChanges } from "../useUnsavedChanges";

/** Full screen on a phone, as the other Settings drawers are. */
export const CUSTOM_FIELD_SHEET =
  "max-md:inset-0 max-md:w-full max-md:rounded-none max-md:border-0";

type Props = {
  record: CustomFieldRecord;
  /** Null: a new field. */
  field: CustomFieldRecordsQuery["customFieldRecords"][number]["fields"][number] | null;
  onClose: () => void;
};

/** A Settings field to add or change, in its drawer. */
export function CustomFieldEditor({ record, field: saved, onClose }: Props) {
  const cache = useCache();
  const [draft, setDraft] = useState<CustomFieldDraft>(() =>
    saved ? customFieldDraftOf(saved) : NEW_CUSTOM_FIELD_DRAFT,
  );
  const [createField, creation] = usePayloadMutation(CreateCustomFieldDocument);
  const [updateField, update] = usePayloadMutation(UpdateCustomFieldDocument);
  const saving = saved ? update : creation;
  const busy = saving.loading;
  const updateInput = saved ? customFieldUpdateInput(saved, draft) : null;
  const changes = saved ? (updateInput ? 1 : 0) : sameDraft(draft, NEW_CUSTOM_FIELD_DRAFT) ? 0 : 1;
  const { blocker, finish } = useUnsavedChanges(changes, onClose);
  const copy = recordCopy(record.recordType);
  const label = draft.label.trim();
  const conflict = conflictMessage(saving.payloadError);
  // A conflict on a field made inactive names the process that starts on it.
  const activeError = !draft.active ? conflict : null;
  const saveLine = !saved && label !== "" && copy.saveLine ? t(copy.saveLine, { label }) : null;
  const sameLabel = saved && label !== "" ? otherFieldWithLabel(record, saved.id, label) : null;
  // A save in flight keeps the drawer open, so its refusal still shows.
  const close = () => !busy && onClose();

  const save = async (event: FormEvent) => {
    event.preventDefault();
    try {
      if (saved) {
        if (!updateInput) return;
        await updateField({ variables: { input: updateInput } });
        toast(t("settings.customFields.saved", { label }));
      } else {
        await createField({
          variables: { input: customFieldCreateInput(record.recordType, draft) },
        });
        toast(t("settings.customFields.added", { label }));
      }
      finish();
      forgetCustomFields(cache);
    } catch {
      // The refusal shows by its field or in the footer.
    }
  };

  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent aria-describedby={undefined} className={CUSTOM_FIELD_SHEET}>
        <form onSubmit={(event) => void save(event)} className="flex min-h-0 flex-1 flex-col">
          <header className="flex items-center gap-4 border-b border-border px-6 py-5">
            <span
              aria-hidden
              className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
            >
              <TypeIcon type={saved?.type ?? draft.type} />
            </span>
            <div className="min-w-0 flex-1">
              <SheetTitle className="truncate">
                {saved ? draft.label.trim() || saved.label : t("settings.customFields.newTitle")}
              </SheetTitle>
              {saved && copy.sublineSettings && (
                <p className="truncate text-[13px] text-muted-foreground">
                  {t(copy.sublineSettings, { type: fieldTypeName(saved.type) })}
                </p>
              )}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("settings.customFields.close")}
              onClick={close}
            >
              <X />
            </Button>
          </header>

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
              labelError={labelErrorMessage(saving.payloadError, {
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
              optionsError={optionsErrorMessage(saving.payloadError, {
                label,
                record: record.label,
              })}
              activeError={activeError}
            />
            {!activeError && (
              <FooterRefusal
                error={saving.payloadError}
                failure={saving.error}
                label={label}
                record={record.label}
              />
            )}
          </div>

          <footer className="flex flex-wrap items-center gap-3 border-t border-border px-6 py-3 max-md:sticky max-md:bottom-0 max-md:bg-background">
            {saved ? (
              <DeleteCustomField field={saved} disabled={busy} onDone={finish} />
            ) : (
              <p className="min-w-0 flex-[1_1_16rem] text-sm text-muted-foreground">{saveLine}</p>
            )}
            <div className="ml-auto flex gap-3">
              <Button type="button" variant="outline" disabled={busy} onClick={close}>
                {t("settings.customFields.cancel")}
              </Button>
              <Button type="submit" disabled={busy || (saved ? !updateInput : !canSaveNew(draft))}>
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

/** The field type's icon in the drawer's header, a cube for a module's field. */
function TypeIcon({ type }: { type: string }) {
  switch (type.toUpperCase()) {
    case "TEXT":
      return <TextT size={20} />;
    case "NUMBER":
      return <Hash size={20} />;
    case "DATE":
      return <CalendarBlank size={20} />;
    case "BOOLEAN":
      return <ToggleLeft size={20} />;
    case "CHOICE":
      return <ListBullets size={20} />;
    case "PERSON":
      return <User size={20} />;
    default:
      return <Rows size={20} />;
  }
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
