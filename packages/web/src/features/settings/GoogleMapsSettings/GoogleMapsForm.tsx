import { useState } from "react";
import { toast } from "sonner";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button, SecretField } from "@getbroccoli/web-sdk/ui";

import {
  RemoveGoogleMapsKeyDocument,
  SaveGoogleMapsKeyDocument,
  type SaveGoogleMapsKeyMutation,
} from "@/__generated__/graphql";
import { useClearCacheForAccess } from "@/apollo";
import { type MessageKey, t } from "@/i18n";

import { RemoveKeyDialog } from "./RemoveKeyDialog";

/** The key field; saving first asks Google for a sample route with the key. */
export function GoogleMapsForm({ hasKey }: { hasKey: boolean }) {
  // What is typed; null keeps the saved key, and Replace starts typing.
  const [newKey, setNewKey] = useState<string | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const clearCacheForAccess = useClearCacheForAccess();
  const [save, saved] = usePayloadMutation(SaveGoogleMapsKeyDocument);
  const [remove, removed] = usePayloadMutation(RemoveGoogleMapsKeyDocument);
  const busy = saved.loading || removed.loading;
  const keepsKey = hasKey && newKey === null;
  const saveFailure = saved.payloadError
    ? refusalOf(saved.payloadError)
    : saved.error
      ? "settings.googleMaps.failed"
      : null;

  const finish = async (change: () => Promise<unknown>, message: MessageKey) => {
    try {
      await change();
      setNewKey(null);
      setConfirmingRemove(false);
      toast.success(t(message));
      // Mileage forms keep whether distances were available under the old key.
      await clearCacheForAccess();
    } catch {
      // `usePayloadMutation` keeps the failure for display.
    }
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void finish(() => save({ variables: { key: newKey ?? "" } }), "settings.googleMaps.saved");
      }}
    >
      <fieldset className="max-w-md" disabled={busy}>
        <SecretField
          id="google-maps-key"
          label={t("settings.googleMaps.key")}
          masked
          savedLabel={t("settings.googleMaps.keySaved")}
          replaceLabel={t("settings.googleMaps.replace")}
          value={keepsKey ? null : (newKey ?? "")}
          onChange={(key) => {
            saved.reset();
            setNewKey(key);
          }}
          error={saveFailure ? t(saveFailure) : undefined}
        />
      </fieldset>
      <div className="flex flex-wrap items-start gap-3">
        {keepsKey ? (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              removed.reset();
              setConfirmingRemove(true);
            }}
          >
            {t("settings.googleMaps.remove")}
          </Button>
        ) : (
          <>
            <Button type="submit" disabled={busy}>
              {t(
                saved.loading ? "settings.googleMaps.checking" : "settings.googleMaps.checkAndSave",
              )}
            </Button>
            {hasKey && (
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  saved.reset();
                  setNewKey(null);
                }}
              >
                {t("settings.googleMaps.cancel")}
              </Button>
            )}
          </>
        )}
      </div>
      <RemoveKeyDialog
        open={confirmingRemove}
        loading={removed.loading}
        failed={Boolean(removed.payloadError || removed.error)}
        onOpenChange={setConfirmingRemove}
        onRemove={() => void finish(() => remove(), "settings.googleMaps.removed")}
      />
    </form>
  );
}

type SaveKeyError = NonNullable<SaveGoogleMapsKeyMutation["system"]["saveGoogleMapsKey"]["error"]>;

const REFUSALS: Partial<Record<string, MessageKey>> = {
  required: "settings.googleMaps.keyRequired",
  rejected: "settings.googleMaps.keyRejected",
  routes_api_off: "settings.googleMaps.routesApiOff",
  billing_off: "settings.googleMaps.billingOff",
  restricted: "settings.googleMaps.keyRestricted",
};

/** Why the key was not saved, worded for the owner. */
function refusalOf(error: SaveKeyError): MessageKey {
  if (error.__typename === "UnavailableError") return "settings.googleMaps.noAnswer";
  const code = error.__typename === "InvalidInputError" ? error.fields[0]?.code : undefined;
  return REFUSALS[code ?? ""] ?? "settings.googleMaps.failed";
}
