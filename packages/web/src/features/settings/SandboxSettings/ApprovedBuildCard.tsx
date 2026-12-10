import { Button } from "@getbroccoli/web-sdk/ui";

import type { SandboxApprovalsQuery, SandboxBuildContentsFragment } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { ReleaseSteps } from "./ReleaseSteps";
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
  /** Why no build can be released now; shown on the newest approval with a disabled Release. */
  refusal?: string | null;
  checking?: boolean;
  onCheckAgain?: () => void;
  busy: boolean;
  disabled: boolean;
  onRelease: (trigger: HTMLElement) => void;
};

/** An approved build as a card: the release it can go out as, or the record that it can't go out. */
export function ApprovedBuildCard({
  approval,
  releasable,
  refusal,
  checking,
  onCheckAgain,
  busy,
  disabled,
  onRelease,
}: Props) {
  const label = buildText(approval.build.release, approval.build.packages);
  const ready = releasable && !busy;
  return (
    <div
      className={`flex flex-wrap items-center gap-4 rounded-xl border px-5 py-4 ${
        releasable ? "border-green-200 bg-green-50" : "border-border"
      }`}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm font-medium wrap-anywhere">
          {ready
            ? t("sandboxes.releaseRequest.ready", { build: label })
            : refusal
              ? t("sandboxes.releaseRequest.approved", { build: label })
              : label}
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
        {ready && <ReleaseSteps approver={approverName(approval)} />}
        {refusal && <p className="text-sm wrap-anywhere">{refusal}</p>}
      </div>
      {refusal && onCheckAgain && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={checking}
          onClick={onCheckAgain}
        >
          {t("sandboxes.releaseRequest.checkAgain")}
        </Button>
      )}
      {refusal && (
        <Button type="button" size="sm" className="shrink-0" disabled>
          {t("sandboxes.releaseRequest.action")}
        </Button>
      )}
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
