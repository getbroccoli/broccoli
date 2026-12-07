import { skipToken, useQuery } from "@apollo/client/react";
import { useEffect, useRef, useState } from "react";
import { PayloadFailure, usePayloadMutation } from "@broccoli/web-sdk/data";

import {
  ReleaseSandboxBuildDocument,
  SandboxReleaseStatusDocument,
  type SandboxBuildReleaseAttemptFragment,
  type SandboxReleaseStatusQuery,
} from "@/__generated__/graphql";

import { rememberSandboxRelease } from "./cache";

const POLL_MS = 2_000;

type Submission = { approvedBuildId: string; previousAttemptId: string | null };
type Readback = SandboxReleaseStatusQuery["sandboxes"];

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
  const status = useReleaseReadback(latest, submitted);
  useReleaseCompletion(status.confirmed, submitted, () =>
    refreshApprovals().then(() =>
      setSubmitted((current) => (current === submitted ? null : current)),
    ),
  );

  const confirm = async (approvedBuildId: string, previousAttemptId: string | null) => {
    try {
      const result = await release({ variables: { input: { approvedBuildId } } });
      if (!result?.attempt || isPending(result.attempt)) {
        setSubmitted({ approvedBuildId, previousAttemptId: null });
      }
      return true;
    } catch (error) {
      if (error instanceof PayloadFailure) return false;
      setSubmitted({ approvedBuildId, previousAttemptId });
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
      : { variables: { approvedBuildId }, fetchPolicy: "network-only" },
  );
  const readback = status.data?.sandboxes;
  const exact =
    approvedBuildId !== null &&
    !status.error &&
    (!readback?.releaseAttempt || readback.releaseAttempt.approval.id === approvedBuildId)
      ? readback
      : undefined;
  const observed = exact?.releaseAttempt;
  const fresh = observed && observed.id !== submitted?.previousAttemptId ? observed : null;
  const attempt =
    exact && latest?.approval.id === approvedBuildId ? observed : (observed ?? latest);
  const checking = submitted !== null && !exact;
  const statusMissing = submitted !== null && Boolean(exact) && !fresh;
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
    confirmed: fresh ? exact : undefined,
  };
}

function useReleaseCompletion(
  readback: Readback | undefined,
  submitted: Submission | null,
  refreshApprovals: () => Promise<unknown>,
) {
  const completed = useRef<string | null>(null);
  useEffect(() => {
    const attempt = readback?.releaseAttempt;
    if (!attempt || isPending(attempt) || completed.current === attempt.id) return;
    completed.current = attempt.id;
    if (submitted?.approvedBuildId === attempt.approval.id && readyBuild(readback, attempt)) {
      window.location.reload();
    } else {
      void refreshApprovals().catch(() => undefined);
    }
  }, [readback, submitted, refreshApprovals]);
}

function isPending(
  attempt: SandboxBuildReleaseAttemptFragment | null | undefined,
): attempt is SandboxBuildReleaseAttemptFragment & {
  phase: "RELEASE_REQUESTED" | "RELEASE_ACTIVATED";
} {
  return attempt?.phase === "RELEASE_REQUESTED" || attempt?.phase === "RELEASE_ACTIVATED";
}

/** The live API answers only once ready. Compare the full image and ordered package identities. */
function readyBuild(readback: Readback | undefined, attempt: SandboxBuildReleaseAttemptFragment) {
  const live = readback?.liveBuild;
  const build = attempt.approval.build;
  return Boolean(
    attempt.phase === "RELEASED" &&
    live?.releaseIdentity &&
    live.releaseIdentity === build.releaseIdentity &&
    live.packages.length === build.packages.length &&
    live.packages.every(({ digest }, index) => digest === build.packages[index]?.digest),
  );
}
