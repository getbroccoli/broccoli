import { useState } from "react";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@getbroccoli/web-sdk/ui";

import type { PermissionSettingsQuery } from "@/__generated__/graphql";
import { DiscardChangesDialog } from "@/features/employees";
import { RecordHistory } from "@/features/records";
import { t } from "@/i18n";
import { PageHeader } from "@/shell";

import type { PermissionProfile } from "../../cache";
import { useUnsavedChanges } from "../../useUnsavedChanges";
import { PROFILE_DESCRIPTION } from "../permissionProfileDescription";
import { changedCount, codeTicksOfProfile, ticksOfProfile } from "../profileDraft";
import type { Ticks } from "../profileGrid";
import { RiskyChangeDialog } from "../RiskyChangeDialog";
import { useAllowedOperations } from "../useAllowedOperations";
import { useProfileSave } from "../useProfileSave";
import { useRiskySave } from "../useRiskySave";
import { WhoHasIt } from "../WhoHasIt";
import { ObjectBrowser } from "./ObjectBrowser";
import type { ChangeTicks } from "./ObjectPanel";
import { ProfileActions } from "./ProfileActions";
import { ProfileKind } from "./ProfileKind";
import { ProfileNameFields } from "./ProfileNameFields";
import { useExtraGrants } from "./useExtraGrants";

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
 * A profile's page: its Allowed operations and grants, and who holds it. Permissions saves the
 * draft; Who has it gives and removes it. A new profile has no holders yet, so no Who has it tab.
 */
export function ProfileEditor({ profile, objects, operations, onEdit, onClose }: Props) {
  const [tab, setTab] = useState<ProfileTab>("permissions");
  // A stored profile names itself once Rename shows the inputs, and keeps them from then on.
  const [renaming, setRenaming] = useState(false);
  const [edits, setEdits] = useState<{ label?: string; description?: string }>({});
  const [ticks, setTicks] = useState<Record<string, Ticks>>(() => ticksOfProfile(profile, objects));
  const { extraGrants, removeExtraGrant } = useExtraGrants(profile, objects, onEdit);
  const operationDraft = useAllowedOperations(profile, operations, onEdit);
  const builtIn = profile?.builtIn ?? false;
  const codeTicks = builtIn && profile ? codeTicksOfProfile(profile, objects) : {};
  const label = edits.label ?? profile?.label ?? "";
  const description = edits.description ?? profile?.description ?? "";
  const name = label.trim() || t("settings.permissions.new");
  const { stored, busy, failure, save } = useProfileSave({
    profile,
    objects,
    operations: operationDraft.changes,
    label,
    description,
    ticks,
    extraGrants,
  });
  const changes =
    changedCount({ profile, objects, label, description, ticks, extraGrants }) +
    (operationDraft.changes ? 1 : 0);

  const { blocker, finish } = useUnsavedChanges(changes, onClose);
  const changeTicks: ChangeTicks = (object, change) => {
    onEdit();
    setTicks((current) => ({ ...current, [object]: change(current[object] ?? {}) }));
  };
  const riskySave = useRiskySave({
    profile,
    objects,
    ticks,
    extraGrants,
    operations: { saved: operationDraft.saved, allowed: operationDraft.allowed },
    save,
    finish,
  });

  return (
    <section className="flex flex-col gap-4">
      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      )}

      <Tabs
        value={tab}
        // A save in flight keeps its tab open, so its refusal still shows.
        onValueChange={(value: ProfileTab) => !busy && setTab(value)}
        className="gap-4"
      >
        <PageHeader
          title={name}
          description={
            <>
              <ProfileKind builtIn={builtIn} />
              {description}
            </>
          }
          actions={
            // A save in flight keeps the page open, so its refusal still shows.
            tab === "permissions" && (
              <ProfileActions
                renamable={Boolean(stored) && !builtIn}
                busy={busy}
                onRename={() => setRenaming(true)}
                onCancel={() => !busy && onClose()}
              />
            )
          }
          trail={[
            { label: t("settings.title"), to: "/settings" },
            { label: t("settings.permissions.nav"), to: "/settings/permissions" },
          ]}
          tabs={
            <TabsList aria-label={t("settings.permissions.tabs")}>
              <TabsTab value="permissions" className="pt-2">
                {t("settings.permissions.tab.permissions")}
              </TabsTab>
              {stored && stored.key !== "EMPLOYEE" && (
                <TabsTab
                  value="who"
                  className="pt-2"
                  aria-label={t("settings.permissions.tab.whoCount", {
                    count: String(stored.peopleCount),
                  })}
                >
                  {t("settings.permissions.tab.who")}{" "}
                  <span className="text-muted-foreground">{stored.peopleCount}</span>
                </TabsTab>
              )}
            </TabsList>
          }
        />

        <TabsPanel value="permissions" className="flex flex-col gap-6">
          {profile?.key !== "EMPLOYEE" && (
            <p className="max-w-[90ch] text-[13px] text-muted-foreground">
              {t("settings.permissions.shownNote", {
                name: label.trim() || t("settings.permissions.thisProfile"),
              })}
            </p>
          )}

          <form
            id="profile-form"
            onSubmit={(event) => void riskySave.submit(event)}
            className="flex flex-col gap-7"
          >
            {(renaming || !profile) && (
              <ProfileNameFields
                label={label}
                description={description}
                readOnly={busy || builtIn}
                autoFocus={!stored && !builtIn}
                onLabelChange={(value) => {
                  onEdit();
                  setEdits({ ...edits, label: value });
                }}
                onDescriptionChange={(value) => {
                  onEdit();
                  setEdits({ ...edits, description: value });
                }}
              />
            )}

            <ObjectBrowser
              objects={objects}
              operations={operations}
              ticks={ticks}
              extraGrants={extraGrants}
              codeTicks={codeTicks}
              profile={profile}
              allowed={operationDraft.allowed}
              disabled={busy}
              onChange={changeTicks}
              onRemoveExtraGrant={removeExtraGrant}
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
          <TabsPanel value="who">
            <WhoHasIt profile={stored} />
          </TabsPanel>
        )}
      </Tabs>

      <DiscardChangesDialog
        open={blocker.status === "blocked"}
        count={changes}
        name={name}
        onDiscard={() => blocker.proceed?.()}
        onKeepEditing={() => blocker.reset?.()}
      />

      <RiskyChangeDialog
        open={riskySave.lines !== null}
        title={t("settings.permissions.risk.title", { name })}
        intro={holdersLine(stored?.peopleCount ?? 0, name)}
        lines={riskySave.lines ?? []}
        note={t("settings.permissions.risk.askedFor")}
        confirmLabel={t("settings.permissions.risk.save", { name })}
        onConfirm={riskySave.confirm}
        onCancel={riskySave.cancel}
      />
    </section>
  );
}

/** Who holds the profile, in the dialog's words; a profile nobody holds has no holders yet. */
function holdersLine(holders: number, name: string): string {
  const params = { count: String(holders), name };
  if (holders === 0) return t("settings.permissions.risk.holdersNone", params);
  if (holders === 1) return t("settings.permissions.risk.holdersOne", params);
  return t("settings.permissions.risk.holders", params);
}
