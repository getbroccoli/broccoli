import { useQuery } from "@apollo/client/react";
import { useRouteContext, useSearch } from "@tanstack/react-router";
import { X } from "@phosphor-icons/react";
import {
  Button,
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  Skeleton,
} from "@getbroccoli/web-sdk/ui";

import {
  CustomFieldRecordsDocument,
  ModuleOptionsSettingsDocument,
  PermissionSettingsDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { CUSTOM_FIELD_SHEET, CustomFieldEditor } from "./CustomFieldEditor";
import { chosenRecord } from "./customFieldDisplay";
import { ModuleFieldDrawer } from "./ModuleFieldDrawer";

type Props = {
  /** Null: a new field. */
  fieldId: string | null;
  onClose: () => void;
};

/** One field over the list: its editor, or a module field's read-only drawer. */
export function CustomFieldStack({ fieldId, onClose }: Props) {
  const { data, error, loading, refetch } = useQuery(CustomFieldRecordsDocument);
  const { record: recordType } = useSearch({ from: "/_authenticated/settings/custom-fields" });
  const modules =
    useQuery(ModuleOptionsSettingsDocument, { fetchPolicy: "cache-first" }).data?.moduleOptions ??
    [];
  const { me } = useRouteContext({ from: "/_authenticated" });
  const canManageSensitive = me.operations.includes("MANAGE_PERMISSIONS") && !me.actingAs;
  // The field's profiles come with the drawer, so a save never starts from an empty catalog.
  const permissionSettings = useQuery(PermissionSettingsDocument, {
    skip: !canManageSensitive,
    fetchPolicy: "cache-and-network",
  });
  const settings = permissionSettings.data?.permissionProfiles ?? null;
  const records = data?.customFieldRecords ?? [];
  const record = chosenRecord(records, recordType);
  const field =
    fieldId === null
      ? null
      : (records.flatMap(({ fields }) => fields).find(({ id }) => id === fieldId) ?? null);
  const fieldRecord = field
    ? records.find(({ fields }) => fields.some(({ id }) => id === field.id))
    : null;
  const shownRecord = fieldRecord ?? record;
  // A module field needs no permission settings; a Settings field waits for them, so the switch
  // and its profile list open with the grants they really hold.
  const settingsField = fieldId === null || field?.addedInSettings === true;
  const waiting =
    settingsField && canManageSensitive && settings === null && !permissionSettings.error;
  const failed =
    error ?? (settingsField && canManageSensitive ? permissionSettings.error : undefined);
  const refetchSettings = async () =>
    (await permissionSettings.refetch()).data?.permissionProfiles ?? null;

  if (data && shownRecord && (fieldId === null || field) && !waiting) {
    if (fieldId === null) {
      return (
        <CustomFieldEditor
          key="new"
          record={shownRecord}
          field={null}
          canManageSensitive={canManageSensitive}
          profiles={settings?.profiles ?? []}
          objects={settings?.objects ?? []}
          refetchSettings={refetchSettings}
          onClose={onClose}
        />
      );
    }
    return field?.addedInSettings ? (
      <CustomFieldEditor
        key={field.id}
        record={shownRecord}
        field={field}
        canManageSensitive={canManageSensitive}
        profiles={settings?.profiles ?? []}
        objects={settings?.objects ?? []}
        refetchSettings={refetchSettings}
        onClose={onClose}
      />
    ) : (
      field && (
        <ModuleFieldDrawer record={shownRecord} field={field} modules={modules} onClose={onClose} />
      )
    );
  }
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent aria-describedby={undefined} className={CUSTOM_FIELD_SHEET}>
        <div className="flex flex-col gap-4 p-6">
          <div className="flex items-center justify-between">
            <SheetTitle className="text-base">
              {loading || waiting ? <Skeleton className="h-6 w-48" /> : null}
              {!loading &&
                !waiting &&
                t(failed ? "settings.customFields.loadFailed" : "settings.customFields.notFound")}
            </SheetTitle>
            <SheetClose
              render={
                <Button variant="ghost" size="icon" aria-label={t("settings.customFields.close")} />
              }
            >
              <X />
            </SheetClose>
          </div>
          {!loading && !waiting && failed && (
            <Button
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => {
                void refetch();
                if (settingsField && canManageSensitive) void permissionSettings.refetch();
              }}
            >
              {t("settings.customFields.retry")}
            </Button>
          )}
          {(loading || waiting) && <Skeleton className="h-40 w-full" />}
        </div>
      </SheetContent>
    </Sheet>
  );
}
