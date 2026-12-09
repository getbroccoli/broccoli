import { Button } from "@getbroccoli/web-sdk/ui";

import type {
  SandboxBuildContentsFragment,
  SandboxBuildReleaseAttemptFragment,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { releaseMoment } from "./sandboxCardText";
import { buildText, isPendingRevert, sameBroccoliImage } from "./sandboxText";

type Props = {
  release: SandboxBuildReleaseAttemptFragment;
  liveBuild: SandboxBuildContentsFragment;
  disabled: boolean;
  onRevert: (trigger: HTMLElement) => void;
};

/** What live runs now, from the release that put it there, with the way back. */
export function LiveBuildCard({ release, liveBuild, disabled, onRevert }: Props) {
  const now = new Date();
  const approvedOn = release.approval.build;
  return (
    <div className="flex items-center gap-4 rounded-xl border border-border px-5 py-4">
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-green-600" />
      <div className="min-w-0 flex-1">
        <p className="text-sm wrap-anywhere">
          {t("sandboxes.liveRunsBuild", {
            build: buildText(liveBuild.release, liveBuild.packages),
          })}
        </p>
        {release.releasedAt && (
          <p className="text-[12.5px] text-muted-foreground wrap-anywhere">
            {t("sandboxes.releaseRequest.released", {
              who: release.requestedBy,
              when: releaseMoment(release.releasedAt, now, "short"),
              sandbox: release.approval.sandboxName,
            })}
          </p>
        )}
        {!sameBroccoliImage(approvedOn, liveBuild) && (
          <p className="text-[12.5px] text-muted-foreground">
            {t("sandboxes.releaseRequest.approvedOn", { release: approvedOn.release })}
          </p>
        )}
      </div>
      {!isPendingRevert(release) && (
        <Button
          type="button"
          variant="destructive"
          size="sm"
          className="shrink-0"
          disabled={disabled}
          onClick={(event) => onRevert(event.currentTarget)}
        >
          {t("sandboxes.revert.open")}
        </Button>
      )}
    </div>
  );
}
