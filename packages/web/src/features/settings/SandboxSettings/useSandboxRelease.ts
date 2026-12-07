import { skipToken, useQuery } from "@apollo/client/react";
import { useEffect, useRef, useState } from "react";
import { PayloadFailure, usePayloadMutation } from "@broccoli/web-sdk/data";

import {
  ReleaseSandboxBuildDocument,
  SandboxReleaseReadinessDocument,
  SandboxReleaseStatusDocument,
  type SandboxBuildReleaseAttemptFragment,
} from "@/__generated__/graphql";

import { rememberSandboxRelease } from "./cache";
import { isReadyRelease, selectReleaseAttempt } from "./sandboxText";

const POLL_MS = 2_000;

type Submission = {
  approvedBuildId: string;
  attemptId: string | null;
  previousAttemptId: string | null;
  awaitingRestart: boolean;
};

export function useSandboxRelease(
  latest: SandboxBuildReleaseAttemptFragment | null | undefined,
  refreshApprovals: () => Promise<unknown>,
) {
  const [submitted, setSubmitted] = useState<Submission | null>(null);
  const [release, mutation] = usePayloadMutation(ReleaseSandboxBuildDocument, {
    update: (cache, { data }) => {
      const attempt = data?.sandboxes.releaseBuild.attempt;
      if (attempt) rememberSandboxRelease(cache, attempt);
    },
  });
  const { matched, ...status } = useReleaseReadback(latest, submitted);
  useReleaseCompletion(matched, submitted?.awaitingRestart !== false, () =>
    refreshApprovals().then(() =>
      setSubmitted((current) => (current === submitted ? null : current)),
    ),
  );

  const confirm = async (approvedBuildId: string, previousAttemptId: string | null) => {
    try {
      const result = await release({ variables: { input: { approvedBuildId } } });
      const attempt = result?.attempt;
      setSubmitted({
        approvedBuildId,
        attemptId: attempt?.id ?? null,
        previousAttemptId: attempt ? null : previousAttemptId,
        awaitingRestart: !attempt || isPending(attempt),
      });
      return true;
    } catch (error) {
      if (error instanceof PayloadFailure) return false;
      setSubmitted({ approvedBuildId, attemptId: null, previousAttemptId, awaitingRestart: true });
      return true;
    }
  };

  return {
    ...status,
    busy: status.busy || mutation.loading,
    requestPending: mutation.loading,
    refusal: mutation.payloadError?.message,
    reset: mutation.reset,
    confirm,
  };
}

function useReleaseReadback(
  latest: SandboxBuildReleaseAttemptFragment | null | undefined,
  submitted: Submission | null,
) {
  const approvedBuildId =
    submitted?.approvedBuildId ?? (isPending(latest) ? latest.approval.id : null);
  const status = useQuery(
    SandboxReleaseStatusDocument,
    approvedBuildId === null
      ? skipToken
      : { variables: { approvedBuildId }, fetchPolicy: "no-cache" },
  );
  const readback = status.data?.sandboxes;
  const exact =
    approvedBuildId !== null &&
    !status.error &&
    (!readback?.releaseAttempt || readback.releaseAttempt.approval.id === approvedBuildId)
      ? readback
      : undefined;
  const observed = exact?.releaseAttempt;
  const { attempt: matched, superseded } = selectReleaseAttempt(observed, submitted);
  const attempt =
    exact && latest?.approval.id === approvedBuildId ? observed : (observed ?? latest);
  const checking = submitted !== null && !exact;
  const statusMissing = submitted !== null && Boolean(exact) && !matched && !superseded;
  const pending =
    isPending(attempt) || (latest?.approval.id !== approvedBuildId && isPending(latest));
  const polling = approvedBuildId !== null && (checking || pending || statusMissing);
  const { startPolling, stopPolling, refetch } = status;

  useEffect(() => {
    if (!polling) return;
    startPolling(POLL_MS);
    return stopPolling;
  }, [polling, startPolling, stopPolling]);

  return {
    attempt,
    busy: pending || checking,
    checking,
    statusUnavailable: approvedBuildId !== null && Boolean(status.error),
    statusMissing,
    checkStatus: () => void refetch().catch(() => undefined),
    matched,
    superseded,
  };
}

function useReleaseCompletion(
  attempt: SandboxBuildReleaseAttemptFragment | null,
  awaitingRestart: boolean,
  refreshApprovals: () => Promise<unknown>,
) {
  const completed = useRef<string | null>(null);
  const checkReady = awaitingRestart && attempt?.phase === "RELEASED";
  const { data, error, loading } = useQuery(
    SandboxReleaseReadinessDocument,
    checkReady ? { fetchPolicy: "no-cache" } : skipToken,
  );
  useEffect(() => {
    if (
      !attempt ||
      isPending(attempt) ||
      completed.current === attempt.id ||
      (checkReady && loading)
    )
      return;
    completed.current = attempt.id;
    if (checkReady && !error && isReadyRelease(data?.sandboxes, attempt)) {
      window.location.reload();
    } else {
      void refreshApprovals().catch(() => undefined);
    }
  }, [attempt, checkReady, data, error, loading, refreshApprovals]);
}

function isPending(
  attempt: SandboxBuildReleaseAttemptFragment | null | undefined,
): attempt is SandboxBuildReleaseAttemptFragment & {
  phase: "RELEASE_REQUESTED" | "RELEASE_ACTIVATED";
} {
  return attempt?.phase === "RELEASE_REQUESTED" || attempt?.phase === "RELEASE_ACTIVATED";
}
