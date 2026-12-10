import { useRef, useState } from "react";
import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button, buttonVariants } from "@getbroccoli/web-sdk/ui";
import { Link } from "@tanstack/react-router";

import { ApproveSandboxBuildDocument, type StoredSandboxQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { BuildContents } from "./BuildContents";
import { rememberSandboxApproval } from "./cache";
import { ConfirmSandboxDialog } from "./ConfirmSandboxDialog";
import { ReleaseSteps } from "./ReleaseSteps";
import { shortRunId } from "./sandboxCardText";
import { buildText } from "./sandboxText";

type Sandbox = NonNullable<StoredSandboxQuery["storedSandbox"]>;
export type ApprovalReviewStatus = "loading" | "failed" | null;

type Selection = Pick<NonNullable<Sandbox["buildApproval"]>, "runId" | "buildDigest">;

type Props = {
  sandbox: Sandbox;
  reviewStatus: ApprovalReviewStatus;
  onRefresh: () => Promise<StoredSandboxQuery["storedSandbox"] | undefined>;
};

export function BuildApproval({ sandbox, reviewStatus, onRefresh }: Props) {
  const { approval, ready, candidate } = approvalReview(sandbox);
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
  const checking = refresh === "loading" || reviewStatus === "loading";
  const refreshFailed = refresh === "failed" || reviewStatus === "failed";
  const canReview = !checking && !refreshFailed;
  const selectionMatches = selected !== null && matchesSelection(candidate, selected);
  const confirming = canReview && selectionMatches;
  if (selected && (!selectionMatches || refreshFailed)) setSelected(null);

  const closeConfirmation = () => {
    mutation.reset();
    setSelected(null);
  };
  const refreshReview = async (selection?: Selection) => {
    closeConfirmation();
    setRefresh("loading");
    try {
      const { candidate: refreshed } = approvalReview(await onRefresh());
      if (selection && matchesSelection(refreshed, selection)) {
        setSelected(selection);
        setRefresh(null);
      } else {
        setRefresh("done");
      }
    } catch {
      setRefresh("failed");
    }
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
        await refreshReview();
        return true;
      }
      return false;
    }
  };

  if (!approval?.approval && !ready && !refresh) return null;
  const canSelect = canReview && !mutation.loading;
  return (
    <section className="flex items-center gap-4 rounded-xl border border-border bg-muted/30 px-5 py-4">
      <div className="flex flex-1 flex-col gap-2">
        <h3 className="font-medium">
          {t(approval?.approval ? "sandboxes.approval.ship" : "sandboxes.approval.heading")}
        </h3>
        {approval?.approval && <ReleaseSteps />}
        {(ready || approval?.approval) && (
          <p className="text-sm text-muted-foreground">{approvalText(sandbox, approval)}</p>
        )}
        {(refreshFailed || refresh === "done") && !checking && (
          <p role="alert" className="text-sm text-destructive">
            {t(refreshFailed ? "sandboxes.approval.refreshFailed" : "sandboxes.approval.changed")}
          </p>
        )}
        {refreshFailed && !checking && (
          <Button type="button" variant="outline" onClick={() => void refreshReview()}>
            {t("sandboxes.retry")}
          </Button>
        )}
      </div>
      {approval?.approval && (
        // The release dialog lives with the approved builds on the list behind this panel.
        <Link to="/settings/sandboxes" className={`${buttonVariants()} shrink-0`}>
          {t("sandboxes.releaseRequest.open")}
        </Link>
      )}
      {candidate && (
        <Button
          ref={trigger}
          type="button"
          aria-disabled={!canSelect}
          className="shrink-0 aria-disabled:opacity-50"
          onClick={() => {
            if (!canSelect) return;
            void refreshReview({ runId: candidate.runId, buildDigest: candidate.buildDigest });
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
          note={t("sandboxes.approval.next")}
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
              run: shortRunId(candidate.runId),
              data: t(`sandboxes.startingData.${sandbox.startingData}`).toLowerCase(),
            })}{" "}
            {candidate.startedByAgent && t("sandboxes.approval.agent")}
          </p>
        </ConfirmSandboxDialog>
      )}
    </section>
  );
}

function approvalReview(sandbox: StoredSandboxQuery["storedSandbox"] | undefined) {
  const run = sandbox?.run;
  const review = sandbox?.buildApproval;
  const approval = review && review.runId === run?.id ? review : null;
  const ready = run?.state === "READY";
  const candidate = ready && approval && !approval.approval && !approval.refusal ? approval : null;
  return { approval, ready, candidate };
}

function matchesSelection(candidate: Selection | null, selected: Selection): boolean {
  return candidate?.runId === selected.runId && candidate.buildDigest === selected.buildDigest;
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
