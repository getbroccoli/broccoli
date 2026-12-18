import { useQuery } from "@apollo/client/react";
import { Button, Skeleton } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { PermissionSettingsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { PageHeader } from "@/shell";

import { isEditableProfile, isModuleProfile, type PermissionProfile } from "../cache";
import { ProfileEditor } from "./ProfileEditor";
import { ModuleProfilePage } from "./ProfileEditor/ModuleProfilePage";

type Props = {
  /** Null: a new profile. */
  profileKey: string | null;
  onClose: () => void;
};

/** One profile's page, or a new one: its name, description and grants. */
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
  const base = edited && edited.key === profileKey ? edited.profile : live;
  // Who holds the profile is no part of the draft, so its count follows the newest loaded one.
  const profile = base && live ? { ...base, peopleCount: live.peopleCount } : base;

  const moduleProfile = profile && isModuleProfile(profile) ? profile : null;

  // Module profiles open read-only to review and remove their core grants.
  if (view && moduleProfile) {
    return <ModuleProfilePage profile={moduleProfile} />;
  }

  // Owner profiles stay read-only, even at their address.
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
    <section className="flex flex-col gap-4">
      <PageHeader
        title={t(profileKey === null ? "settings.permissions.new" : "settings.permissions.nav")}
        trail={[
          { label: t("settings.title"), to: "/settings" },
          { label: t("settings.permissions.nav"), to: "/settings/permissions" },
        ]}
      />
      {loading ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <div role={error ? "alert" : undefined} className="flex flex-col items-start gap-3 text-sm">
          <p className={error ? "text-destructive" : "text-muted-foreground"}>
            {t(error ? "settings.permissions.loadFailed" : "settings.permissions.notFound")}
          </p>
          {error && (
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              {t("settings.permissions.retry")}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
