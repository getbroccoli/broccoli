import { useRef, useState } from "react";
import { PayloadFailure, usePayloadMutation } from "@broccoli/web-sdk/data";
import { Button } from "@broccoli/web-sdk/ui";

import { ApproveSandboxBuildDocument, type StoredSandboxQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { BuildContents } from "./BuildContents";
import { rememberSandboxApproval } from "./cache";
import { ConfirmSandboxDialog } from "./ConfirmSandboxDialog";
import { buildText } from "./sandboxText";

type Sandbox = NonNullable<StoredSandboxQuery["storedSandbox"]>;

type Selection = Pick<NonNullable<Sandbox["buildApproval"]>, "runId" | "buildDigest">;

type Props = {
  sandbox: Sandbox;
  onRefresh: () => Promise<unknown>;
};

export function BuildApproval({ sandbox, onRefresh }: Props) {
  const run = sandbox.run;
  const approval = sandbox.buildApproval?.runId === run?.id ? sandbox.buildApproval : null;
  const ready = run?.state === "READY";
  const candidate = ready && approval && !approval.approval && !approval.refusal ? approval : null;
  const [selected, setSelected] = useState<Selection | null>(null);
  const [refresh, setRefresh] = useState<"loading" | "failed" | "done" | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [approve, mutation] = usePayloadMutation(ApproveSandboxBuildDocument, {
    update: (cache, { data }, { variables }) => {
      const payload = data?.sandboxes.approveBuild;
      if (payload?.approvedSandboxBuild && !payload.error) {
        rememberSandboxApproval(cache, variables.input, payload.approvedSandboxBuild);
      }
    },
  });
  const confirming =
    selected !== null &&
    candidate?.runId === selected.runId &&
    candidate.buildDigest === selected.buildDigest;
  if (selected && !confirming) setSelected(null);

  const refreshReview = async () => {
    setRefresh("loading");
    try {
      await onRefresh();
      setRefresh("done");
    } catch {
      setRefresh("failed");
    }
  };
  const closeConfirmation = () => {
    mutation.reset();
    setSelected(null);
  };
  const confirm = async () => {
    if (!confirming) return false;
    try {
      const result = await approve({
        variables: { input: { sandboxId: sandbox.id, ...selected } },
      });
      return Boolean(result?.approvedSandboxBuild);
    } catch (error) {
      if (staleApproval(error)) {
        closeConfirmation();
        await refreshReview();
        return true;
      }
      return false;
    }
  };

  if (!approval?.approval && !ready && !refresh) return null;
  const canSelect = refresh !== "loading" && refresh !== "failed" && !mutation.loading;
  return (
    <section className="flex flex-col items-start gap-2 rounded-xl border border-border p-4">
      <h3 className="font-medium">{t("sandboxes.approval.heading")}</h3>
      {(ready || approval?.approval) && (
        <p className="text-sm text-muted-foreground">{approvalText(sandbox, approval)}</p>
      )}
      {refresh && (
        <p role="alert" className="text-sm text-destructive">
          {t(
            refresh === "failed"
              ? "sandboxes.approval.refreshFailed"
              : "sandboxes.approval.changed",
          )}
        </p>
      )}
      {refresh === "failed" && (
        <Button type="button" variant="outline" onClick={() => void refreshReview()}>
          {t("sandboxes.retry")}
        </Button>
      )}
      {candidate && (
        <Button
          ref={trigger}
          type="button"
          aria-disabled={!canSelect}
          className="aria-disabled:opacity-50"
          onClick={() => {
            if (!canSelect) return;
            mutation.reset();
            setRefresh(null);
            setSelected({ runId: candidate.runId, buildDigest: candidate.buildDigest });
          }}
        >
          {t("sandboxes.approval.action")}
        </Button>
      )}
      {candidate && (
        <ConfirmSandboxDialog
          key={`${candidate.runId}:${candidate.buildDigest}`}
          open={confirming}
          returnFocus={trigger}
          onOpenChange={(open) => {
            if (!open) closeConfirmation();
          }}
          title={t("sandboxes.approval.title", {
            build: buildText(candidate.build.release, candidate.build.packages),
          })}
          description={t("sandboxes.approval.description")}
          pending={mutation.loading}
          error={mutation.payloadError?.message ?? t("sandboxes.actionFailed")}
          confirmLabel={t("sandboxes.approval.action")}
          onConfirm={confirm}
        >
          <section className="flex flex-col gap-2">
            <h4 className="text-sm font-medium">{t("sandboxes.approval.contents")}</h4>
            <BuildContents build={candidate.build} showAdditions />
          </section>
          <p className="text-sm wrap-anywhere">
            {t("sandboxes.approval.provenance", {
              sandbox: sandbox.name,
              run: candidate.runId,
              data: t(`sandboxes.startingData.${sandbox.startingData}`).toLowerCase(),
            })}{" "}
            {candidate.startedByAgent && t("sandboxes.approval.agent")}
          </p>
        </ConfirmSandboxDialog>
      )}
    </section>
  );
}

function approvalText(sandbox: Sandbox, approval: Sandbox["buildApproval"]) {
  if (approval?.approval) return t("sandboxes.approval.approved");
  if (!sandbox.releaseIdentity) return t("sandboxes.approval.noImage");
  if (approval?.refusal) return approval.refusal;
  if (!approval) return t("sandboxes.approval.unavailable");
  return t("sandboxes.approval.unapproved", {
    build: buildText(sandbox.release, sandbox.packages),
  });
}

function staleApproval(error: unknown) {
  const failure: unknown = error instanceof PayloadFailure ? error.payloadError : null;
  return (
    typeof failure === "object" &&
    failure !== null &&
    "__typename" in failure &&
    (failure.__typename === "ConflictError" || failure.__typename === "NotFoundError")
  );
}
