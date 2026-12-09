import { useLazyQuery } from "@apollo/client/react";
import { type RefObject, useEffect, useState } from "react";
import { Skeleton } from "@broccoli/web-sdk/ui";

import {
  SandboxRevertPreviewDocument,
  type SandboxBuildReleaseAttemptFragment,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { BuildContents } from "./BuildContents";
import { ConfirmSandboxDialog } from "./ConfirmSandboxDialog";
import { buildText, formatReleaseTime, revertChangeLines } from "./sandboxText";
import type { RevertRequest } from "./useSandboxRevert";

type Props = {
  release: SandboxBuildReleaseAttemptFragment;
  returnFocus: RefObject<HTMLElement | null>;
  pending: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: (request: RevertRequest) => Promise<boolean>;
};

/** Shows what a revert loses, asks the owner to acknowledge it, then confirms. */
export function RevertReleaseDialog({
  release,
  returnFocus,
  pending,
  error,
  onClose,
  onConfirm,
}: Props) {
  const [load, preview] = useLazyQuery(SandboxRevertPreviewDocument, {
    fetchPolicy: "no-cache",
  });
  const [acknowledged, setAcknowledged] = useState(false);
  useEffect(() => {
    void load({ variables: { releaseId: release.id } });
  }, [load, release.id]);
  const served = preview.data?.sandboxes.revertPreview;
  const blocked = !served || served.refusal !== null || !acknowledged;
  const confirm = async () => {
    if (!served || served.refusal !== null) return false;
    return onConfirm({
      releaseId: served.release.id,
      approvedBuildId: served.release.approval.id,
      evidence: served.evidence,
      previousBuild: served.previousBuild,
    });
  };
  return (
    <ConfirmSandboxDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("sandboxes.revert.title", {
        build: buildText(release.approval.build.release, release.approval.build.packages),
      })}
      description={t("sandboxes.releaseRequest.released", {
        who: release.requestedBy,
        when: formatReleaseTime(release.releasedAt ?? release.requestedAt),
        sandbox: release.approval.sandboxName,
      })}
      confirmLabel={t("sandboxes.revert.confirm")}
      destructive
      confirmDisabled={blocked}
      pending={pending}
      error={error}
      returnFocus={returnFocus}
      onConfirm={confirm}
    >
      {preview.error ? (
        <p role="alert" className="text-sm text-destructive">
          {t("sandboxes.actionFailed")}
        </p>
      ) : served ? (
        <>
          <ul className="divide-y rounded-xl border border-border text-sm">
            {revertChangeLines(served.changes).map((line) => (
              <li key={line} className="px-3 py-2 wrap-anywhere">
                {line}
              </li>
            ))}
          </ul>
          <p className="text-sm wrap-anywhere">
            {t("sandboxes.revert.catchAll", {
              previous: buildText(served.previousBuild.release, served.previousBuild.packages),
            })}
          </p>
          <p className="text-sm wrap-anywhere">{t("sandboxes.revert.whatComesBack")}</p>
          <BuildContents build={served.previousBuild} />
          <p className="text-sm">{t("sandboxes.revert.offline")}</p>
          <p className="text-sm">{t("sandboxes.revert.undo")}</p>
          {served.refusal && (
            <p role="alert" className="text-sm text-destructive wrap-anywhere">
              {served.refusal}
            </p>
          )}
          {served.refusal === null && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4"
                checked={acknowledged}
                disabled={pending}
                onChange={(event) => setAcknowledged(event.target.checked)}
              />
              <span>{t("sandboxes.revert.acknowledge")}</span>
            </label>
          )}
        </>
      ) : (
        <Skeleton className="h-40 rounded-xl" />
      )}
    </ConfirmSandboxDialog>
  );
}
