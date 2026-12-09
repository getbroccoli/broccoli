import { Button } from "@getbroccoli/web-sdk/ui";

import type { SandboxApprovalsQuery, SandboxBuildContentsFragment } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { approverName, releaseMoment } from "./sandboxCardText";
import { buildText } from "./sandboxText";

export type ReleaseChoice =
  SandboxApprovalsQuery["sandboxes"]["approvedBuilds"]["edges"][number]["node"];

type Props = {
  approval: ReleaseChoice;
  /**
   * The live build the release would replace, so the card is green, or null when the build can't be
   * released now.
   */
  releasable: SandboxBuildContentsFragment | null;
  busy: boolean;
  disabled: boolean;
  onRelease: (trigger: HTMLElement) => void;
};

/** An approved build as a card: the release it can go out as, or the record that it can't go out. */
export function ApprovedBuildCard({ approval, releasable, busy, disabled, onRelease }: Props) {
  const label = buildText(approval.build.release, approval.build.packages);
  return (
    <div
      className={`flex items-center gap-4 rounded-xl border px-5 py-4 ${
        releasable ? "border-green-200 bg-green-50" : "border-border"
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium wrap-anywhere">
          {releasable && !busy ? t("sandboxes.releaseRequest.ready", { build: label }) : label}
        </p>
        <p
          className={`text-[12.5px] wrap-anywhere ${
            releasable ? "text-green-800" : "text-muted-foreground"
          }`}
        >
          {t("sandboxes.approval.approvedTested", {
            who: approverName(approval),
            when: releaseMoment(approval.approvedAt, new Date(), "short"),
            sandbox: approval.sandboxName,
          })}
        </p>
      </div>
      {releasable && (
        <Button
          type="button"
          size="sm"
          className="shrink-0"
          disabled={disabled}
          onClick={(event) => onRelease(event.currentTarget)}
        >
          {t(
            approval.releaseAttempt?.phase === "RELEASE_REFUSED"
              ? "sandboxes.releaseRequest.retry"
              : "sandboxes.releaseRequest.action",
          )}
        </Button>
      )}
    </div>
  );
}
