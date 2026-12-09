import { skipToken, useQuery } from "@apollo/client/react";
import { useEffect, useRef, useState } from "react";
import { PayloadFailure, usePayloadMutation } from "@broccoli/web-sdk/data";

import {
  RevertSandboxReleaseDocument,
  SandboxRevertReadbackDocument,
  type SandboxBuildContentsFragment,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { buildText, isRevertedRelease } from "./sandboxText";
import { isAuthorityRefusal } from "./useSandboxRelease";
import { useDiscoveryExpired, useStatusPolling } from "./useStatusPolling";

/** The preview the owner confirmed, kept until live runs the previous build again. */
export type RevertRequest = {
  releaseId: string;
  approvedBuildId: string;
  evidence: string;
  previousBuild: SandboxBuildContentsFragment;
};

type RevertWatch = RevertRequest & { previous: string };

type RevertProgress = { reverted: boolean; refused: string | null; missing: boolean };

/** Confirms one revert and follows it until live runs the previous build again. */
export function useSandboxRevert(refreshApprovals: () => Promise<unknown>) {
  const { watching, ...request } = useRevertRequest();
  const progress = useRevertReadback(watching);
  useRevertCompletion(watching, progress, refreshApprovals);
  const settled = progress.reverted || progress.refused !== null || progress.missing;
  return { ...request, reverting: settled ? null : watching };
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
function useRevertReadback(watching: RevertWatch | null): RevertProgress {
  const status = useQuery(
    SandboxRevertReadbackDocument,
    watching
      ? { variables: { approvedBuildId: watching.approvedBuildId }, fetchPolicy: "no-cache" }
      : skipToken,
  );
  const readback = status.data?.sandboxes;
  const reverted =
    watching !== null && isRevertedRelease(readback, watching.releaseId, watching.previousBuild);
  const refused = readback?.releaseAttempt?.revert?.refusal ?? null;
  const invisible =
    watching !== null &&
    !status.loading &&
    !status.error &&
    (readback?.releaseAttempt?.revert ?? null) === null;
  const missing = useDiscoveryExpired(invisible ? watching : null);
  useStatusPolling(
    watching !== null && !reverted && refused === null && !missing,
    status.startPolling,
    status.stopPolling,
  );
  return { reverted, refused, missing };
}

function useRevertCompletion(
  watching: RevertWatch | null,
  { reverted, refused, missing }: RevertProgress,
  refreshApprovals: () => Promise<unknown>,
) {
  const finished = useRef<RevertWatch | null>(null);
  useEffect(() => {
    if (!watching || finished.current === watching) return;
    if (reverted) {
      finished.current = watching;
      window.location.reload();
      return;
    }
    if (refused === null && !missing) return;
    finished.current = watching;
    void refreshApprovals().catch(() => undefined);
  }, [watching, reverted, refused, missing, refreshApprovals]);
}
