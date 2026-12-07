import { useRef, useState } from "react";
import { usePayloadMutation } from "@broccoli/web-sdk/data";
import { Button } from "@broccoli/web-sdk/ui";

import {
  ApproveSandboxBuildDocument,
  SandboxApprovalsDocument,
  StoredSandboxDocument,
  type SandboxBuildContentsFragment,
  type StoredSandboxQuery,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { BuildContents } from "./BuildContents";
import { ConfirmSandboxDialog } from "./ConfirmSandboxDialog";
import { buildText } from "./sandboxText";

type Sandbox = NonNullable<StoredSandboxQuery["storedSandbox"]>;

export function BuildApproval({
  sandbox,
  live,
}: {
  sandbox: Sandbox;
  live?: SandboxBuildContentsFragment;
}) {
  const run = sandbox.run;
  const approval = sandbox.buildApproval?.runId === run?.id ? sandbox.buildApproval : null;
  const [selected, setSelected] = useState<NonNullable<Sandbox["buildApproval"]> | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [approve, mutation] = usePayloadMutation(ApproveSandboxBuildDocument, {
    refetch: [StoredSandboxDocument, SandboxApprovalsDocument],
  });
  if (!approval?.approval && run?.state !== "READY") return null;
  const label = buildText(sandbox.release, sandbox.packages);
  return (
    <section className="flex flex-col items-start gap-2 rounded-xl border border-border p-4">
      <h3 className="font-medium">{t("sandboxes.approval.heading")}</h3>
      <p className="text-sm text-muted-foreground">
        {approval?.approval
          ? t("sandboxes.approval.approved")
          : (approval?.refusal ??
            (approval
              ? t("sandboxes.approval.unapproved", { build: label })
              : t(
                  sandbox.releaseIdentity
                    ? "sandboxes.approval.unavailable"
                    : "sandboxes.approval.noImage",
                )))}
      </p>
      {approval && !approval.approval && !approval.refusal && (
        <Button ref={trigger} type="button" onClick={() => setSelected(approval)}>
          {t("sandboxes.approval.action")}
        </Button>
      )}
      {selected && run?.state === "READY" && selected.runId === run.id && (
        <ConfirmSandboxDialog
          open
          returnFocus={trigger}
          onOpenChange={(open) => {
            if (!open) {
              mutation.reset();
              setSelected(null);
            }
          }}
          title={t("sandboxes.approval.title", {
            build: buildText(selected.build.release, selected.build.packages),
          })}
          description={t("sandboxes.approval.description")}
          pending={mutation.loading}
          error={mutation.payloadError?.message ?? t("sandboxes.actionFailed")}
          confirmLabel={t("sandboxes.approval.action")}
          onConfirm={async () =>
            Boolean(
              (
                await approve({
                  variables: {
                    input: {
                      sandboxId: sandbox.id,
                      runId: selected.runId,
                      buildDigest: selected.buildDigest,
                    },
                  },
                }).catch(() => null)
              )?.approvedSandboxBuild,
            )
          }
        >
          <section className="flex flex-col gap-2">
            <h4 className="text-sm font-medium">{t("sandboxes.approval.contents")}</h4>
            <BuildContents build={selected.build} live={live} />
          </section>
          <p className="text-sm wrap-anywhere">
            {t("sandboxes.approval.provenance", {
              sandbox: sandbox.name,
              run: selected.runId,
              data: t(`sandboxes.startingData.${sandbox.startingData}`).toLowerCase(),
            })}{" "}
            {selected.startedByAgent && t("sandboxes.approval.agent")}
          </p>
        </ConfirmSandboxDialog>
      )}
    </section>
  );
}
