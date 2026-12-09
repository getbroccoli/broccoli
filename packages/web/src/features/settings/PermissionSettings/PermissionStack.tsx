import { useQuery } from "@apollo/client/react";
import { ShieldCheck, X } from "@phosphor-icons/react";
import { useState } from "react";
import {
  Button,
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  Skeleton,
} from "@broccoli/web-sdk/ui";

import { PermissionSettingsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { isEditableProfile, type PermissionProfile } from "../cache";
import { PROFILE_SHEET, ProfileEditor } from "./ProfileEditor";

type Props = {
  /** Null: a new profile. */
  profileKey: string | null;
  onClose: () => void;
};

/** One profile over the list, or a new one: its name, description and grants. */
export function PermissionStack({ profileKey, onClose }: Props) {
  const { data, error, loading, refetch } = useQuery(PermissionSettingsDocument);
  const view = data?.permissionProfiles;
  const live = view?.profiles.find(({ key }) => key === profileKey) ?? null;
  // The profile the whole draft comes from: the newest loaded until the user edits, then the
  // revision the edit started from, so a refresh never mixes two revisions into one draft.
  const [edited, setEdited] = useState<{
    key: string | null;
    profile: PermissionProfile | null;
  } | null>(null);
  const profile = edited && edited.key === profileKey ? edited.profile : live;

  // Owner and module profiles stay read-only, even at their address.
  if (view && (profileKey === null || (profile && isEditableProfile(profile)))) {
    return (
      <ProfileEditor
        key={profile ? `${profile.key}:${profile.updatedAt}` : "new"}
        profile={profile}
        objects={view.objects}
        operations={view.operations}
        onEdit={() => setEdited((current) => current ?? { key: profileKey, profile: live })}
        onClose={onClose}
      />
    );
  }
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent aria-describedby={undefined} className={PROFILE_SHEET}>
        <div className="flex flex-col gap-4 p-6">
          <div className="flex items-center justify-between">
            <SheetTitle className="flex items-center gap-3 text-base">
              {loading ? (
                <Skeleton className="h-6 w-48" />
              ) : (
                <>
                  <ShieldCheck aria-hidden size={20} className="text-muted-foreground" />
                  {t(error ? "settings.permissions.loadFailed" : "settings.permissions.notFound")}
                </>
              )}
            </SheetTitle>
            <SheetClose
              render={
                <Button variant="ghost" size="icon" aria-label={t("settings.permissions.close")} />
              }
            >
              <X />
            </SheetClose>
          </div>
          {!loading && error && (
            <Button
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => void refetch()}
            >
              {t("settings.permissions.retry")}
            </Button>
          )}
          {loading && <Skeleton className="h-40 w-full" />}
        </div>
      </SheetContent>
    </Sheet>
  );
}
