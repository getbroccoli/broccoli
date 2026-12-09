import { Button } from "@broccoli/web-sdk/ui";

import type {
  SandboxBuildContentsFragment,
  SandboxBuildReleaseAttemptFragment,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { buildText, formatReleaseTime, releaseFailureText } from "./sandboxText";
import { useSandboxRelease } from "./useSandboxRelease";
import { useSandboxRevert } from "./useSandboxRevert";

type Props = {
  release: ReturnType<typeof useSandboxRelease>;
  revert: ReturnType<typeof useSandboxRevert>;
  liveBuild: SandboxBuildContentsFragment | null | undefined;
};

/** The latest release attempt and its refusal or outcome. */
export function ReleaseStatus({ release, revert, liveBuild }: Props) {
  const { attempt, watchedBuild } = release;
  return (
    <>
      {revert.reverting && (
        <p role="status" className="text-sm">
          {t("sandboxes.revert.reverting", { previous: revert.reverting.previous })}
        </p>
      )}
      {attempt && (
        <div role="status" className="rounded-xl border border-border px-4 py-3">
          <p className="text-sm font-medium wrap-anywhere">
            {t("sandboxes.releaseRequest.status", {
              build: buildText(attempt.approval.build.release, attempt.approval.build.packages),
            })}
          </p>
          <p className="mt-1 text-sm wrap-anywhere">{releaseStatusText(attempt, liveBuild)}</p>
          {attempt.failure && (
            <p className="mt-1 text-sm">{t("sandboxes.releaseRequest.failure.putBack")}</p>
          )}
          {attempt.refusal === "LIVE_BUILD_CHANGED" && (
            <p className="mt-1 text-sm">{t("sandboxes.releaseRequest.freshTest")}</p>
          )}
          <p className="mt-1 text-sm text-muted-foreground wrap-anywhere">
            {attempt.phase === "RELEASED" && attempt.releasedAt
              ? t("sandboxes.releaseRequest.released", {
                  who: attempt.requestedBy,
                  when: formatReleaseTime(attempt.releasedAt),
                  sandbox: attempt.approval.sandboxName,
                })
              : t("sandboxes.releaseRequest.requested", {
                  who: attempt.requestedBy,
                  when: formatReleaseTime(attempt.requestedAt),
                })}
          </p>
        </div>
      )}
      {release.superseded && (
        <p role="status" className="text-sm">
          {t("sandboxes.releaseRequest.superseded")}
        </p>
      )}
      {watchedBuild && (release.statusUnavailable || release.statusMissing || release.checking) && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p role="status">
            {t(
              release.statusUnavailable
                ? "sandboxes.releaseRequest.statusUnavailable"
                : release.statusMissing
                  ? "sandboxes.releaseRequest.statusMissing"
                  : "sandboxes.releaseRequest.checking",
              watchedBuild,
            )}
          </p>
          {(release.statusUnavailable || release.statusMissing) && (
            <Button type="button" variant="outline" onClick={release.checkStatus}>
              {t("sandboxes.releaseRequest.checkStatus")}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

/** What the release card says, from the revert outcome first and the release otherwise. */
function releaseStatusText(
  attempt: SandboxBuildReleaseAttemptFragment,
  liveBuild: SandboxBuildContentsFragment | null | undefined,
): string {
  if (attempt.revert?.refusal) {
    return t(`sandboxes.revert.refusal.${attempt.revert.refusal}`);
  }
  if (attempt.phase === "RELEASE_REVERTED") {
    return liveBuild
      ? t("sandboxes.revert.done", {
          previous: buildText(liveBuild.release, liveBuild.packages),
        })
      : t("sandboxes.releaseRequest.phase.RELEASE_REVERTED");
  }
  if (attempt.refusal) return t(`sandboxes.releaseRequest.refusal.${attempt.refusal}`);
  return releaseFailureText(attempt) ?? t(`sandboxes.releaseRequest.phase.${attempt.phase}`);
}
