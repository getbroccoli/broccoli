import { Check } from "@phosphor-icons/react";
import type { RefObject } from "react";

import type {
  ApprovedSandboxBuildFragment,
  SandboxBuildContentsFragment,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { ConfirmSandboxDialog } from "./ConfirmSandboxDialog";
import { approverName, releaseMoment } from "./sandboxCardText";
import { buildText } from "./sandboxText";

type Props = {
  approval: ApprovedSandboxBuildFragment;
  liveBuild: SandboxBuildContentsFragment;
  returnFocus: RefObject<HTMLElement | null>;
  pending: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: () => Promise<boolean>;
};

export function ReleaseBuildDialog({
  approval,
  liveBuild,
  returnFocus,
  pending,
  error,
  onClose,
  onConfirm,
}: Props) {
  const livePackages = new Map(liveBuild.packages.map((pkg) => [pkg.module, pkg]));
  const changes = approval.build.packages.filter(
    ({ module, digest }) => livePackages.get(module)?.digest !== digest,
  );
  return (
    <ConfirmSandboxDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("sandboxes.releaseRequest.title", {
        build: buildText(approval.build.release, approval.build.packages),
      })}
      description={t("sandboxes.releaseRequest.approval", {
        who: approverName(approval),
        when: releaseMoment(approval.approvedAt, new Date(), "short"),
      })}
      confirmLabel={t("sandboxes.releaseRequest.confirm")}
      pending={pending}
      error={error ?? t("sandboxes.actionFailed")}
      returnFocus={returnFocus}
      onConfirm={onConfirm}
    >
      <section className="flex flex-col gap-2">
        <h4 className="text-sm font-medium">{t("sandboxes.releaseRequest.changes")}</h4>
        <ul className="divide-y rounded-xl border border-border text-sm">
          {changes.map(({ module, version, digest }) => {
            const current = livePackages.get(module);
            return (
              <li key={module} className="px-3 py-2 wrap-anywhere">
                {current?.version === version ? (
                  <>
                    {t("sandboxes.releaseRequest.replaced", { module, version })}
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t("sandboxes.releaseRequest.currentDigest")} <code>{current.digest}</code>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t("sandboxes.releaseRequest.testedDigest")} <code>{digest}</code>
                    </p>
                  </>
                ) : (
                  t(
                    current ? "sandboxes.releaseRequest.updated" : "sandboxes.releaseRequest.added",
                    { module, version },
                  )
                )}
              </li>
            );
          })}
          <li className="px-3 py-2">{t("sandboxes.releaseRequest.migrations")}</li>
          <li className="px-3 py-2">{t("sandboxes.releaseRequest.restart")}</li>
        </ul>
      </section>
      <p className="flex items-start gap-2 text-sm wrap-anywhere">
        <Check size={16} className="mt-0.5 shrink-0 text-green-700" aria-hidden />
        <span>
          {t("sandboxes.releaseRequest.baseline", {
            build: buildText(liveBuild.release, liveBuild.packages),
          })}
        </span>
      </p>
      <p className="rounded-xl bg-muted p-3 text-sm font-medium">
        {t("sandboxes.releaseRequest.backup")} {t("sandboxes.releaseRequest.putBackFromBackup")}
      </p>
    </ConfirmSandboxDialog>
  );
}
