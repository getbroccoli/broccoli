import { ShieldCheck, X } from "@phosphor-icons/react";
import { type FormEvent, useState } from "react";
import {
  Button,
  Input,
  Label,
  Sheet,
  SheetContent,
  SheetTitle,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@broccoli/web-sdk/ui";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { DiscardChangesDialog } from "@/features/employees";
import { RecordHistory } from "@/features/records";
import { t } from "@/i18n";

import type { PermissionProfile } from "../cache";
import { useUnsavedChanges } from "../useUnsavedChanges";
import { objectLabel } from "./objectLabel";
import { PermissionGrid } from "./PermissionGrid";
import { PROFILE_DESCRIPTION } from "./permissionProfileDescription";
import { changedCount, ticksOfProfile, toggleTick } from "./profileDraft";
import { toggleEditField, toggleSensitiveField, type Ticks } from "./profileGrid";
import { useProfileSave } from "./useProfileSave";
import { WhoHasIt } from "./WhoHasIt";

/** Full screen on a phone, as the locations stack is. */
export const PROFILE_SHEET = "max-md:inset-0 max-md:w-full max-md:rounded-none max-md:border-0";

type ProfileTab = "permissions" | "who";

type Props = {
  /** Null: a new profile. */
  profile: PermissionProfile | null;
  objects: PermissionSettingsQuery["permissionProfiles"]["objects"];
  /** Called on every change, so the stack keeps the revision the edit started from. */
  onEdit: () => void;
  onClose: () => void;
};

/**
 * A profile's grants and who holds it, in its stack: Permissions saves the draft, Who has it gives
 * and removes it. A new profile has no holders yet, so no Who has it tab.
 */
export function ProfileEditor({ profile, objects, onEdit, onClose }: Props) {
  const [tab, setTab] = useState<ProfileTab>("permissions");
  const [edits, setEdits] = useState<{ label?: string; description?: string }>({});
  const [ticks, setTicks] = useState<Record<string, Ticks>>(() => ticksOfProfile(profile, objects));
  const label = edits.label ?? profile?.label ?? "";
  const description = edits.description ?? profile?.description ?? "";
  const { stored, busy, failure, save } = useProfileSave({
    profile,
    objects,
    label,
    description,
    ticks,
  });
  const changes = changedCount({ profile, objects, label, description, ticks });

  const { blocker, finish } = useUnsavedChanges(changes, onClose);
  // A save in flight keeps the stack open, so its refusal still shows.
  const close = () => !busy && onClose();
  const changeTicks = (object: string, change: (ticks: Ticks) => Ticks) => {
    onEdit();
    setTicks((current) => ({ ...current, [object]: change(current[object] ?? {}) }));
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await save()) finish();
  };

  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent aria-describedby={undefined} className={PROFILE_SHEET}>
        <header className="flex items-center gap-4 border-b border-border px-6 py-5">
          <span
            aria-hidden
            className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
          >
            <ShieldCheck size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <SheetTitle className="truncate">
              {stored?.label ?? t("settings.permissions.new")}
            </SheetTitle>
            <p className="truncate text-[13px] text-muted-foreground">
              {t("settings.permissions.title")}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("settings.permissions.close")}
            onClick={close}
          >
            <X />
          </Button>
        </header>

        <Tabs
          value={tab}
          // A save in flight keeps its tab open, so its refusal still shows.
          onValueChange={(value: ProfileTab) => !busy && setTab(value)}
          className="min-h-0 flex-1 gap-0"
        >
          <TabsList aria-label={t("settings.permissions.tabs")} className="px-6 pt-1">
            <TabsTab value="permissions" className="pt-2">
              {t("settings.permissions.tab.permissions")}
            </TabsTab>
            {stored && (
              <TabsTab value="who" className="pt-2">
                {t("settings.permissions.tab.who")}
              </TabsTab>
            )}
          </TabsList>

          <TabsPanel value="permissions" className="subtle-scrollbar flex-1 overflow-y-auto">
            <form
              id="profile-form"
              onSubmit={(event) => void submit(event)}
              className="flex flex-col gap-7 px-6 py-6"
            >
              <div className="flex flex-col gap-2">
                <Label htmlFor="profile-name">{t("settings.permissions.name")}</Label>
                <Input
                  id="profile-name"
                  value={label}
                  autoFocus={!stored}
                  readOnly={busy}
                  onChange={(event) => {
                    onEdit();
                    setEdits({ ...edits, label: event.target.value });
                  }}
                />
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="profile-description">
                  {t("settings.permissions.descriptionField")}
                </Label>
                <Input
                  id="profile-description"
                  value={description}
                  readOnly={busy}
                  aria-describedby="profile-description-hint"
                  onChange={(event) => {
                    onEdit();
                    setEdits({ ...edits, description: event.target.value });
                  }}
                />
                <p id="profile-description-hint" className="text-[13px] text-muted-foreground">
                  {t("settings.permissions.descriptionHint")}
                </p>
              </div>

              <ObjectGrids objects={objects} ticks={ticks} disabled={busy} onChange={changeTicks} />

              {stored && (
                <RecordHistory
                  recordType="PERMISSION_PROFILE"
                  recordId={stored.key}
                  description={PROFILE_DESCRIPTION}
                />
              )}
            </form>
          </TabsPanel>

          {stored && (
            <TabsPanel value="who" className="subtle-scrollbar flex-1 overflow-y-auto px-6 py-6">
              <WhoHasIt profile={stored} />
            </TabsPanel>
          )}
        </Tabs>

        {tab === "permissions" && (
          <footer className="flex flex-wrap items-center gap-3 border-t border-border px-6 py-3 max-md:sticky max-md:bottom-0 max-md:bg-background">
            {failure && (
              <p role="alert" className="w-full text-sm text-destructive">
                {failure}
              </p>
            )}
            <div className="ml-auto flex gap-3">
              <Button type="button" variant="outline" disabled={busy} onClick={close}>
                {t("settings.permissions.cancel")}
              </Button>
              <Button type="submit" form="profile-form" disabled={busy}>
                {t("settings.permissions.save")}
              </Button>
            </div>
          </footer>
        )}

        <DiscardChangesDialog
          open={blocker.status === "blocked"}
          count={changes}
          name={stored?.label ?? t("settings.permissions.new")}
          onDiscard={() => blocker.proceed?.()}
          onKeepEditing={() => blocker.reset?.()}
        />
      </SheetContent>
    </Sheet>
  );
}

type GridsProps = {
  objects: Props["objects"];
  ticks: Record<string, Ticks>;
  disabled: boolean;
  onChange: (object: string, change: (ticks: Ticks) => Ticks) => void;
};

/** One grid per object, each passing its ticks' changes back by object. */
function ObjectGrids({ objects, ticks, disabled, onChange }: GridsProps) {
  return objects.map((entry) => (
    <section key={entry.object} className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{objectLabel(entry.object)}</h3>
      <PermissionGrid
        object={entry}
        ticks={ticks[entry.object] ?? {}}
        disabled={disabled}
        onToggle={(scope, action, checked) =>
          onChange(entry.object, (current) => toggleTick(current, scope, action, checked))
        }
        onToggleEdit={(scope, field, checked) =>
          onChange(entry.object, (current) =>
            toggleEditField(
              current,
              scope,
              field,
              checked,
              entry.fields.filter((one) => !one.sensitive).map(({ name }) => name),
            ),
          )
        }
        onToggleSensitive={(scope, column, field, checked) =>
          onChange(entry.object, (current) =>
            toggleSensitiveField(current, scope, column, field, checked),
          )
        }
      />
    </section>
  ));
}
