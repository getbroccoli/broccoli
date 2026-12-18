import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { toast } from "sonner";

import { RemoveProfileCoreGrantDocument, RecordHistoryDocument } from "@/__generated__/graphql";
import { RecordHistory } from "@/features/records";
import { t } from "@/i18n";
import { PageHeader } from "@/shell";

import { rememberProfile, type PermissionProfile } from "../../cache";
import { PROFILE_DESCRIPTION } from "../permissionProfileDescription";
import { coreGrantLabel } from "../coreGrants";
import { profileFailure } from "../profileFailure";
import { GrantList } from "./GrantList";

type Props = {
  /** The module profile whose core grants the page lists. */
  profile: PermissionProfile;
};

/** A module profile's read-only page: its core grants, each removable, and its history. */
export function ModuleProfilePage({ profile }: Props) {
  const [removeCoreGrant, removal] = usePayloadMutation(RemoveProfileCoreGrantDocument, {
    update: (cache, { data }) => {
      const saved = data?.permissions.removeProfileCoreGrant.profile;
      if (saved) rememberProfile(cache, saved);
    },
    refetch: [RecordHistoryDocument],
  });
  const failure = profileFailure(removal.payloadError, removal.error, profile.label);

  const remove = async (grantKey: string) => {
    try {
      const saved = await removeCoreGrant({
        variables: {
          input: { key: profile.key, updatedAt: profile.updatedAt, grantKey },
        },
      });
      if (saved.profile) toast(t("settings.permissions.saved", { name: saved.profile.label }));
    } catch {
      // A refusal shows under the page heading.
    }
  };

  return (
    <section className="flex flex-col gap-4">
      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      )}
      <PageHeader
        title={profile.label}
        description={profile.description ?? undefined}
        trail={[
          { label: t("settings.title"), to: "/settings" },
          { label: t("settings.permissions.nav"), to: "/settings/permissions" },
        ]}
      />
      <div className="flex flex-col gap-6">
        <GrantList
          titleKey="settings.permissions.coreGrants.title"
          noteKey="settings.permissions.coreGrants.note"
          rows={profile.coreGrants.map((grant) => ({
            label: coreGrantLabel(grant, profile.key),
            onRemove: () => void remove(grant.key),
          }))}
          disabled={removal.loading}
        />
        <RecordHistory
          recordType="PERMISSION_PROFILE"
          recordId={profile.key}
          description={PROFILE_DESCRIPTION}
        />
      </div>
    </section>
  );
}
