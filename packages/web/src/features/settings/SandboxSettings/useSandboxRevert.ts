import { skipToken, useQuery } from "@apollo/client/react";
import { useEffect, useRef, useState } from "react";
import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";

import {
  RevertSandboxReleaseDocument,
  SandboxRevertReadbackDocument,
  type SandboxBuildContentsFragment,
  type SandboxBuildReleaseAttemptFragment,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { buildText, isPendingRevert, revertProgress } from "./sandboxText";
import { isAuthorityRefusal } from "./useSandboxRelease";
import { useDiscoveryWindow, useStatusPolling } from "./useStatusPolling";

/** The preview the owner confirmed, kept until live runs the previous build again. */
export type RevertRequest = {
  releaseId: string;
  approvedBuildId: string;
  evidence: string;
  previousBuild: SandboxBuildContentsFragment;
};

type RevertWatch = RevertRequest & { previous: string };

type RevertProgress = ReturnType<typeof revertProgress>;

/** Confirms one revert and follows it until live runs the previous build again. */
export function useSandboxRevert(
  latest: SandboxBuildReleaseAttemptFragment | null | undefined,
  refreshApprovals: () => Promise<unknown>,
) {
  const { watching, ...request } = useRevertRequest();
  const pending = isPendingRevert(latest) ? latest : null;
  const progress = useRevertReadback(watching, pending);
  useRevertCompletion(watching, pending, progress, refreshApprovals);
  return { ...request, reverting: watching && progress === "reverting" ? watching : null };
}

function useRevertRequest() {
  const [watching, setWatching] = useState<RevertWatch | null>(null);
  const [request, mutation] = usePayloadMutation(RevertSandboxReleaseDocument);
  const confirm = async ({
    releaseId,
    approvedBuildId,
    evidence,
    previousBuild,
  }: RevertRequest) => {
    const watch = {
      releaseId,
      approvedBuildId,
      evidence,
      previousBuild,
      previous: buildText(previousBuild.release, previousBuild.packages),
    };
    // Stop following the previous attempt so its outcome cannot hide this request.
    setWatching(null);
    try {
      await request({ variables: { input: { releaseId, evidence, acknowledged: true } } });
      setWatching(watch);
      return true;
    } catch (error) {
      if (error instanceof PayloadFailure || isAuthorityRefusal(error)) return false;
      // Live restarts before it answers; the request stays pending on the release row.
      setWatching(watch);
      return true;
    }
  };
  return {
    watching,
    confirm,
    pending: mutation.loading,
    error: isAuthorityRefusal(mutation.error)
      ? t("sandboxes.revert.ownerOnly")
      : mutation.payloadError?.message,
    reset: mutation.reset,
  };
}

/** The reverted release and the build live runs, polled until the revert settles or goes missing. */
function useRevertReadback(
  watching: RevertWatch | null,
  pending: SandboxBuildReleaseAttemptFragment | null,
): RevertProgress {
  const approvedBuildId = watching?.approvedBuildId ?? pending?.approval.id ?? null;
  const status = useQuery(
    SandboxRevertReadbackDocument,
    approvedBuildId === null
      ? skipToken
      : { variables: { approvedBuildId }, fetchPolicy: "no-cache" },
  );
  const readback = status.data?.sandboxes;
  const watch =
    watching ?? (pending ? { releaseId: pending.id, previousBuild: readback?.liveBuild } : null);
  const invisible =
    watch !== null &&
    !status.loading &&
    !status.error &&
    (readback?.releaseAttempt?.revert ?? null) === null;
  const discovering = useDiscoveryWindow(watching !== null && invisible ? watching : null);
  const progress = watch ? revertProgress(readback, watch, { discovering }) : "reverting";
  useStatusPolling(
    watch !== null && progress === "reverting",
    status.startPolling,
    status.stopPolling,
  );
  return progress;
}

function useRevertCompletion(
  watching: RevertWatch | null,
  pending: SandboxBuildReleaseAttemptFragment | null,
  progress: RevertProgress,
  refreshApprovals: () => Promise<unknown>,
) {
  const finished = useRef<string | null>(null);
  const releaseId = watching?.releaseId ?? pending?.id ?? null;
  useEffect(() => {
    if (!releaseId) {
      finished.current = null;
      return;
    }
    if (progress === "reverting" || finished.current === releaseId) return;
    finished.current = releaseId;
    if (progress === "reverted") {
      window.location.reload();
      return;
    }
    void refreshApprovals().catch(() => undefined);
  }, [releaseId, progress, refreshApprovals]);
}
