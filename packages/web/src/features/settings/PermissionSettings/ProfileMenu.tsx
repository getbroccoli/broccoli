import { DotsThree } from "@phosphor-icons/react";
import { useState } from "react";
import { toast } from "sonner";
import { PayloadFailure, useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";

import {
  DeletePermissionProfileDocument,
  DuplicatePermissionProfileDocument,
  SetPermissionProfileActiveDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { forgetProfile, isCustomProfile, type PermissionProfile, rememberProfile } from "../cache";
import { DeleteProfileDialog } from "./DeleteProfileDialog";
import { type DeactivationReason, deactivationRisk, type RiskLabel } from "./profileRisks";
import { RiskyChangeDialog } from "./RiskyChangeDialog";

type Props = {
  profile: PermissionProfile;
  /** Reloads the list after a refusal, so a count that changed elsewhere shows. */
  onRefresh: () => void;
};

/** A profile row's ⋯ menu: duplicate any profile, switch Admin and custom profiles on or off, delete a custom one nobody holds. */
export function ProfileMenu({ profile, onRefresh }: Props) {
  const cache = useCache();
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [duplicateProfile, duplication] = usePayloadMutation(DuplicatePermissionProfileDocument, {
    update: (cache, { data }) => {
      const copy = data?.permissions.duplicateProfile.profile;
      if (copy) rememberProfile(cache, copy);
    },
  });
  const [setActive, switching] = usePayloadMutation(SetPermissionProfileActiveDocument, {
    update: (cache, { data }) => {
      const changed = data?.permissions.setProfileActive.profile;
      if (changed) rememberProfile(cache, changed);
    },
  });
  const [deleteProfile, deletion] = usePayloadMutation(DeletePermissionProfileDocument);
  const held = profile.peopleCount > 0;

  const duplicate = async () => {
    try {
      const copy = await duplicateProfile({ variables: { input: { key: profile.key } } });
      toast(t("settings.permissions.added", { name: copy.profile?.label ?? profile.label }));
    } catch {
      toast.error(t("settings.permissions.failed"));
    }
  };

  const switchActive = async () => {
    try {
      await setActive({
        variables: {
          input: { key: profile.key, active: !profile.active, updatedAt: profile.updatedAt },
        },
      });
      toast(
        t(profile.active ? "settings.permissions.deactivated" : "settings.permissions.activated", {
          name: profile.label,
        }),
      );
    } catch (error) {
      toast.error(
        error instanceof PayloadFailure
          ? (error as PayloadFailure<{ message: string }>).payloadError.message
          : t(
              profile.active
                ? "settings.permissions.deactivateFailed"
                : "settings.permissions.activateFailed",
            ),
      );
      onRefresh();
    }
  };

  const deactivation = deactivationRisk(profile);

  const switchOrAsk = () => {
    if (deactivation !== null) {
      setConfirmDeactivate(true);
      return;
    }
    void switchActive();
  };

  const deactivationLines = deactivationLinesOf(profile, deactivation);

  const remove = async () => {
    try {
      await deleteProfile({ variables: { input: { key: profile.key } } });
      toast(t("settings.permissions.deleted", { name: profile.label }));
      forgetProfile(cache, profile.id);
    } catch (error) {
      // A zero that went stale is the server's refusal, with the count it saw.
      toast.error(
        error instanceof PayloadFailure
          ? (error as PayloadFailure<{ message: string }>).payloadError.message
          : t("settings.permissions.deleteFailed"),
      );
      onRefresh();
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("settings.permissions.more", { name: profile.label })}
            />
          }
        >
          <DotsThree weight="bold" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto max-w-80">
          <DropdownMenuItem disabled={duplication.loading} onClick={() => void duplicate()}>
            {t("settings.permissions.duplicate")}
          </DropdownMenuItem>
          {canSwitchActive(profile) && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={switching.loading} onClick={switchOrAsk}>
                {t(
                  profile.active
                    ? "settings.permissions.deactivate"
                    : "settings.permissions.activate",
                )}
              </DropdownMenuItem>
            </>
          )}
          {isCustomProfile(profile) && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={held || deletion.loading}
                onClick={() => setConfirmDelete(true)}
                className="flex-col items-start gap-0.5"
              >
                <span>{t("settings.permissions.delete")}</span>
                {held && (
                  <small className="text-xs text-muted-foreground">
                    {profile.peopleCount === 1
                      ? t("settings.permissions.deleteBlockedOne")
                      : t("settings.permissions.deleteBlocked", {
                          count: String(profile.peopleCount),
                        })}
                  </small>
                )}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <RiskyChangeDialog
        open={confirmDeactivate}
        title={t("settings.permissions.deactivate.title", { name: profile.label })}
        lines={deactivationLines}
        confirmLabel={t("settings.permissions.deactivate")}
        onConfirm={() => {
          setConfirmDeactivate(false);
          void switchActive();
        }}
        onCancel={() => setConfirmDeactivate(false)}
      />
      <DeleteProfileDialog
        open={confirmDelete}
        profileLabel={profile.label}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          void remove();
        }}
      />
    </>
  );
}

/** Why the switch asks, in the dialog's words; an unrisky switch shows no line. */
function deactivationLinesOf(
  profile: PermissionProfile,
  reason: DeactivationReason | null,
): RiskLabel[] {
  switch (reason) {
    case null:
      return [];
    case "DEACTIVATES_ADMIN":
      return [{ name: t("settings.permissions.deactivate.admin"), why: null }];
    case "DEACTIVATES_PROFILE_HELD_BY_PEOPLE":
      return [
        {
          name: t("settings.permissions.deactivate.held", {
            count: String(profile.peopleCount),
            name: profile.label,
          }),
          why: null,
        },
      ];
  }
}

/** Admin and a workspace's custom profiles switch off; Employee, Owner and module profiles stay on. */
function canSwitchActive(profile: { key: string }): boolean {
  return isCustomProfile(profile) || profile.key === "ADMIN";
}
