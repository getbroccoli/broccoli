import { toast } from "sonner";
import { useState } from "react";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button } from "@getbroccoli/web-sdk/ui";

import { DeleteCustomFieldDocument, UpdateCustomFieldDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { forgetCustomFields } from "../cache";

type Props = {
  field: { id: string; label: string };
  disabled: boolean;
  /**
   * Runs first, so a sensitive field leaves every profile before it goes; a refusal stops the
   * delete, and `restore` puts the profiles back when the server refuses it anyway.
   */
  beforeDelete: () => Promise<{ refusal: string | null; restore: () => Promise<void> }>;
  /** Closes the drawer once the field is gone, or inactive because it can't go. */
  onDone: () => void;
};

/** Deletes a Settings field nobody has filled in; otherwise offers to make it inactive instead. */
export function DeleteCustomField({ field, disabled, beforeDelete, onDone }: Props) {
  const cache = useCache();
  const [deleteField, deletion] = usePayloadMutation(DeleteCustomFieldDocument);
  const [deactivate, update] = usePayloadMutation(UpdateCustomFieldDocument);
  const [profileRefusal, setProfileRefusal] = useState<string | null>(null);
  const busy = disabled || deletion.loading || update.loading;
  const conflict =
    deletion.payloadError?.__typename === "ConflictError" ? deletion.payloadError.message : null;
  const failed = deletion.payloadError !== null || deletion.error !== undefined;
  const inactiveRefusal = update.payloadError?.message ?? null;

  const remove = async () => {
    const profiles = await beforeDelete();
    if (profiles.refusal) {
      setProfileRefusal(profiles.refusal);
      return;
    }
    setProfileRefusal(null);
    try {
      await deleteField({ variables: { input: { id: field.id } } });
      toast(t("settings.customFields.deleted", { label: field.label }));
      forgetCustomFields(cache);
      onDone();
    } catch {
      // The refusal shows beside the button; the profiles were saved before it and go back.
      await profiles.restore();
    }
  };

  const makeInactive = async () => {
    try {
      await deactivate({ variables: { input: { id: field.id, active: false } } });
      toast(t("settings.customFields.saved", { label: field.label }));
      forgetCustomFields(cache);
      onDone();
    } catch {
      // The refusal shows beside the button.
    }
  };

  return (
    <div className="flex min-w-0 flex-[1_1_20rem] flex-col gap-1">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          className="text-destructive hover:text-destructive"
          disabled={busy}
          onClick={() => void remove()}
        >
          {t("settings.customFields.delete")}
        </Button>
        <p className="text-[13px] text-muted-foreground">{t("settings.customFields.deleteHint")}</p>
      </div>
      {(conflict || failed) && (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          {conflict ?? t("settings.customFields.deleteFailed")}
          {conflict && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void makeInactive()}
            >
              {t("settings.customFields.makeInactive")}
            </Button>
          )}
        </p>
      )}
      {inactiveRefusal && (
        <p role="alert" className="text-sm text-destructive">
          {inactiveRefusal}
        </p>
      )}
      {profileRefusal && (
        <p role="alert" className="text-sm text-destructive">
          {profileRefusal}
        </p>
      )}
    </div>
  );
}
