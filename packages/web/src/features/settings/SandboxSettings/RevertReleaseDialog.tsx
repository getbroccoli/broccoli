import { useLazyQuery } from "@apollo/client/react";
import { Database } from "@phosphor-icons/react";
import { type RefObject, useEffect, useState } from "react";
import { Skeleton } from "@getbroccoli/web-sdk/ui";

import {
  SandboxRevertPreviewDocument,
  type SandboxBuildReleaseAttemptFragment,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { ConfirmSandboxDialog } from "./ConfirmSandboxDialog";
import { releaseMoment } from "./sandboxCardText";
import { buildText, revertChangeLines } from "./sandboxText";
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
  const now = new Date();
  const releasedAt = release.releasedAt ?? release.requestedAt;
  const whenShort = releaseMoment(releasedAt, now, "short");
  const whenLong = releaseMoment(releasedAt, now, "long");
  const previous = served
    ? buildText(served.previousBuild.release, served.previousBuild.packages)
    : null;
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
      title={t("sandboxes.revert.title", { when: whenLong })}
      description={previous ? t("sandboxes.revert.description", { previous }) : ""}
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
          <section className="rounded-xl bg-red-50 p-4 wrap-anywhere">
            <h4 className="text-sm font-medium text-red-800">
              {t("sandboxes.revert.lostHeading", { when: whenShort })}
            </h4>
            <ul className="mt-2 list-disc pl-5 text-sm">
              {[...revertChangeLines(served.changes), t("sandboxes.revert.anyOther")].map(
                (line) => (
                  <li key={line}>{line}</li>
                ),
              )}
            </ul>
            <p className="mt-2 text-[12.5px] text-red-800">{t("sandboxes.revert.redo")}</p>
          </section>
          <p className="flex gap-3 rounded-xl bg-muted p-3 text-sm wrap-anywhere">
            <Database size={16} className="mt-0.5 shrink-0" aria-hidden />
            <span>{t("sandboxes.revert.backupNote")}</span>
          </p>
          <p className="text-[12.5px] text-muted-foreground wrap-anywhere">
            {t("sandboxes.revert.whatComesBack")}
          </p>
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
              <span>{t("sandboxes.revert.acknowledge", { when: whenLong })}</span>
            </label>
          )}
        </>
      ) : (
        <Skeleton className="h-40 rounded-xl" />
      )}
    </ConfirmSandboxDialog>
  );
}
