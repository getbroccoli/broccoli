import { MapPin } from "@phosphor-icons/react";
import { useState } from "react";
import { toast } from "sonner";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { DrawerForm, Input, Label, Notice } from "@getbroccoli/web-sdk/ui";

import {
  CreateLocationDocument,
  LocationSettingsDocument,
  type LocationSettingsQuery,
  UpdateLocationDocument,
} from "@/__generated__/graphql";
import { DiscardChangesDialog } from "@/features/employees";
import { t } from "@/i18n";

import { DeleteLocation } from "./DeleteLocation";
import {
  type LocationDraft,
  locationCreateInput,
  locationUpdateInput,
  saveLine,
  termsNote,
} from "./locationDraft";
import { saveFailure } from "./saveFailure";
import { useUnsavedChanges } from "../useUnsavedChanges";

type Props = {
  /** Null: a new location. */
  location: LocationSettingsQuery["locations"][number] | null;
  allTerms: LocationSettingsQuery["allTerms"];
  onClose: () => void;
};

/** A location's name and terms in its stack, saved together; a new location when there is none. */
export function LocationEditor({ location, allTerms, onClose }: Props) {
  const defaultTermsId = allTerms.find(({ isDefault }) => isDefault)!.id;
  const saved = location && { id: location.id, name: location.name, termsId: location.terms.id };
  // Only the fields edited; the others follow the saved location, so a reload never turns into a change.
  const [edits, setEdits] = useState<Partial<LocationDraft>>({});
  const draft: LocationDraft = {
    name: edits.name ?? location?.name ?? "",
    termsId: edits.termsId ?? location?.terms.id ?? defaultTermsId,
  };
  // The table is in the server's order, so it reloads with a new location in its place.
  const [createLocation, creation] = usePayloadMutation(CreateLocationDocument, {
    refetch: [LocationSettingsDocument],
  });
  const [updateLocation, update] = usePayloadMutation(UpdateLocationDocument);
  const saving = location ? update : creation;
  const busy = saving.loading;
  const failure = saveFailure(saving.payloadError, saving.error);
  const termsNameOf = (id: string) => allTerms.find((terms) => terms.id === id)?.name ?? "";
  const line = saveLine({ saved, draft, termsName: termsNameOf(draft.termsId) });
  const changes = [
    draft.name.trim() !== (saved?.name ?? ""),
    draft.termsId !== (saved?.termsId ?? defaultTermsId),
  ].filter(Boolean).length;

  const { blocker, finish } = useUnsavedChanges(changes, onClose);

  const save = async () => {
    const name = draft.name.trim();
    try {
      if (saved) {
        const input = locationUpdateInput(saved, draft, defaultTermsId);
        if (!input) return;
        await updateLocation({ variables: { input } });
        toast(t("settings.locations.saved", { name }));
      } else {
        await createLocation({ variables: { input: locationCreateInput(draft, defaultTermsId) } });
        toast(t("settings.locations.added", { name }));
      }
      finish();
    } catch {
      // The refusal shows under the form.
    }
  };

  return (
    <DrawerForm
      icon={<MapPin size={20} />}
      title={location?.name ?? t("settings.locations.new")}
      subtitle={location && [peopleText(location.peopleCount), location.terms.name].join(" · ")}
      busy={busy}
      canSave={line !== null}
      note={line}
      onSave={() => void save()}
      onClose={onClose}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="location-name">{t("settings.locations.name")}</Label>
        <Input
          id="location-name"
          value={draft.name}
          autoFocus={!location}
          readOnly={busy}
          onChange={(event) => setEdits({ ...edits, name: event.target.value })}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="location-terms">{t("settings.locations.terms")}</Label>
        <select
          id="location-terms"
          aria-describedby="location-terms-hint"
          className="h-9 rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          value={draft.termsId}
          disabled={busy}
          onChange={(event) => setEdits({ ...edits, termsId: event.target.value })}
        >
          {allTerms.map(({ id, name, isDefault }) => (
            <option key={id} value={id}>
              {isDefault ? t("settings.locations.defaultOption", { name }) : name}
            </option>
          ))}
        </select>
        <p id="location-terms-hint" className="text-[13px] text-muted-foreground">
          {t("settings.locations.termsHint")}
        </p>
        {location && draft.termsId !== location.terms.id && (
          <Notice>
            {termsNote({
              name: location.name,
              fromTerms: location.terms.name,
              toTerms: termsNameOf(draft.termsId),
              peopleCount: location.peopleCount,
            })}
          </Notice>
        )}
      </div>

      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {t(failure, { name: draft.name.trim() })}
        </p>
      )}

      {location && (
        <DeleteLocation location={location} disabled={saving.loading} onDeleted={finish} />
      )}
      <DiscardChangesDialog
        open={blocker.status === "blocked"}
        count={changes}
        name={location?.name ?? t("settings.locations.new")}
        onDiscard={() => blocker.proceed?.()}
        onKeepEditing={() => blocker.reset?.()}
      />
    </DrawerForm>
  );
}

function peopleText(count: number): string {
  return count === 1
    ? t("settings.locations.peopleOne")
    : t("settings.locations.people", { count: String(count) });
}
