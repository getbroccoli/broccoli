import { useState } from "react";
import {
  Button,
  Input,
  Label,
  Sheet,
  SheetContent,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@broccoli/web-sdk/ui";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { DiscardChangesDialog } from "@/features/employees";
import { RecordHistory } from "@/features/records";
import { t } from "@/i18n";

import type { PermissionProfile } from "../../cache";
import { useUnsavedChanges } from "../../useUnsavedChanges";
import { AllowedSections } from "../AllowedSections";
import { PROFILE_DESCRIPTION } from "../permissionProfileDescription";
import { changedCount, codeTicksOfProfile, ticksOfProfile } from "../profileDraft";
import type { Ticks } from "../profileGrid";
import { RiskyChangeDialog } from "../RiskyChangeDialog";
import { useAllowedOperations } from "../useAllowedOperations";
import { useProfileSave } from "../useProfileSave";
import { useRiskySave } from "../useRiskySave";
import { WhoHasIt } from "../WhoHasIt";
import { ObjectGrids, type ChangeTicks } from "./ObjectGrids";
import { ProfileHeader } from "./ProfileHeader";

/** Full screen on a phone, as the locations stack is. */
export const PROFILE_SHEET = "max-md:inset-0 max-md:w-full max-md:rounded-none max-md:border-0";

type ProfileTab = "permissions" | "who";

type Props = {
  /** Null: a new profile. */
  profile: PermissionProfile | null;
  objects: PermissionSettingsQuery["permissionProfiles"]["objects"];
  /** Every operation the editor offers, in the server's order. */
  operations: PermissionSettingsQuery["permissionProfiles"]["operations"];
  /** Called on every change, so the stack keeps the revision the edit started from. */
  onEdit: () => void;
  onClose: () => void;
};

/**
 * A profile's Allowed operations and grants, and who holds it, in its stack: Permissions saves the
 * draft, Who has it gives and removes it. A new profile has no holders yet, so no Who has it tab.
 */
export function ProfileEditor({ profile, objects, operations, onEdit, onClose }: Props) {
  const [tab, setTab] = useState<ProfileTab>("permissions");
  const [edits, setEdits] = useState<{ label?: string; description?: string }>({});
  const [ticks, setTicks] = useState<Record<string, Ticks>>(() => ticksOfProfile(profile, objects));
  const operationDraft = useAllowedOperations(profile, operations, onEdit);
  const builtIn = profile?.builtIn ?? false;
  const codeTicks = builtIn && profile ? codeTicksOfProfile(profile, objects) : {};
  const label = edits.label ?? profile?.label ?? "";
  const description = edits.description ?? profile?.description ?? "";
  const { stored, busy, failure, save } = useProfileSave({
    profile,
    objects,
    operations: operationDraft.changes,
    label,
    description,
    ticks,
  });
  const changes =
    changedCount({ profile, objects, label, description, ticks }) +
    (operationDraft.changes ? 1 : 0);

  const { blocker, finish } = useUnsavedChanges(changes, onClose);
  // A save in flight keeps the stack open, so its refusal still shows.
  const close = () => !busy && onClose();
  const changeTicks: ChangeTicks = (object, change) => {
    onEdit();
    setTicks((current) => ({ ...current, [object]: change(current[object] ?? {}) }));
  };
  const riskySave = useRiskySave({
    profile,
    objects,
    ticks,
    operations: { saved: operationDraft.saved, allowed: operationDraft.allowed },
    save,
    finish,
  });

  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent aria-describedby={undefined} className={PROFILE_SHEET}>
        <ProfileHeader
          label={stored?.label ?? t("settings.permissions.new")}
          builtIn={builtIn}
          onClose={close}
        />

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
            {stored && stored.key !== "EMPLOYEE" && (
              <TabsTab value="who" className="pt-2">
                {t("settings.permissions.tab.who")}
              </TabsTab>
            )}
          </TabsList>

          <TabsPanel value="permissions" className="subtle-scrollbar flex-1 overflow-y-auto">
            <form
              id="profile-form"
              onSubmit={(event) => void riskySave.submit(event)}
              className="flex flex-col gap-7 px-6 py-6"
            >
              <div className="flex flex-col gap-2">
                <Label htmlFor="profile-name">{t("settings.permissions.name")}</Label>
                <Input
                  id="profile-name"
                  value={label}
                  autoFocus={!stored && !builtIn}
                  readOnly={busy || builtIn}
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
                  readOnly={busy || builtIn}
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

              <ObjectGrids
                objects={objects}
                ticks={ticks}
                codeTicks={codeTicks}
                disabled={busy}
                onChange={changeTicks}
              />

              <AllowedSections
                profile={profile}
                operations={operations}
                allowed={operationDraft.allowed}
                disabled={busy}
                onToggle={operationDraft.toggle}
                onReset={operationDraft.reset}
              />

              {stored && (
                <RecordHistory
                  recordType="PERMISSION_PROFILE"
                  recordId={stored.key}
                  description={PROFILE_DESCRIPTION}
                />
              )}
            </form>
          </TabsPanel>

          {stored && stored.key !== "EMPLOYEE" && (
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

        <RiskyChangeDialog
          open={riskySave.lines !== null}
          title={t("settings.permissions.risk.title")}
          lines={riskySave.lines ?? []}
          confirmLabel={t("settings.permissions.risk.save")}
          pending={busy}
          onConfirm={riskySave.confirm}
          onCancel={riskySave.cancel}
        />
      </SheetContent>
    </Sheet>
  );
}
