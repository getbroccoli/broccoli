import { DotsThree } from "@phosphor-icons/react";
import { toast } from "sonner";
import { PayloadFailure, useCache, usePayloadMutation } from "@broccoli/web-sdk/data";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@broccoli/web-sdk/ui";

import {
  DeletePermissionProfileDocument,
  DuplicatePermissionProfileDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { forgetProfile, isCustomProfile, type PermissionProfile, rememberProfile } from "../cache";

type Props = {
  profile: PermissionProfile;
  /** Reloads the list after a refusal, so a count that changed elsewhere shows. */
  onRefresh: () => void;
};

/** A profile row's ⋯ menu: duplicate any profile, delete a custom one nobody holds. */
export function ProfileMenu({ profile, onRefresh }: Props) {
  const cache = useCache();
  const [duplicateProfile, duplication] = usePayloadMutation(DuplicatePermissionProfileDocument, {
    update: (cache, { data }) => {
      const copy = data?.permissions.duplicateProfile.profile;
      if (copy) rememberProfile(cache, copy);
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
        {isCustomProfile(profile) && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              disabled={held || deletion.loading}
              onClick={() => void remove()}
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
  );
}
