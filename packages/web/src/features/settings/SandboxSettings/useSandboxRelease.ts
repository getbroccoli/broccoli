import { skipToken, useQuery } from "@apollo/client/react";
import { useEffect, useRef, useState } from "react";
import { PayloadFailure, usePayloadMutation } from "@broccoli/web-sdk/data";

import {
  ReleaseSandboxBuildDocument,
  SandboxReleaseReadinessDocument,
  SandboxReleaseStatusDocument,
  type SandboxBuildReleaseAttemptFragment,
} from "@/__generated__/graphql";
import { applicationErrorOf } from "@/apollo";
import { t } from "@/i18n";

import { buildText, isReadyRelease, selectReleaseAttempt } from "./sandboxText";

const POLL_MS = 2_000;
const DISCOVERY_MS = 30_000;

type Submission = {
  approvedBuildId: string;
  attemptId: string | null;
  previousAttemptId: string | null;
  awaitingRestart: boolean;
  build: string;
  sandbox: string;
};

export function useSandboxRelease(
  latest: SandboxBuildReleaseAttemptFragment | null | undefined,
  refreshApprovals: () => Promise<unknown>,
) {
  const { submitted, clearSubmission, ...request } = useReleaseRequest();
  const { matched, ...status } = useReleaseReadback(latest, submitted);
  useReleaseCompletion(matched, submitted?.awaitingRestart !== false, () =>
    refreshApprovals().then(clearSubmission),
  );
  return { ...status, ...request, busy: status.busy || request.requestPending };
}

function useReleaseRequest() {
  const [submitted, setSubmitted] = useState<Submission | null>(null);
  const [authorityRefused, setAuthorityRefused] = useState(false);
  const [release, mutation] = usePayloadMutation(ReleaseSandboxBuildDocument);

  const confirm = async ({
    approvedBuildId,
    previousAttemptId,
    build,
    sandbox,
  }: Pick<Submission, "approvedBuildId" | "previousAttemptId" | "build" | "sandbox">) => {
    setAuthorityRefused(false);
    try {
      const result = await release({ variables: { input: { approvedBuildId } } });
      const attempt = result?.attempt;
      setSubmitted({
        approvedBuildId,
        attemptId: attempt?.id ?? null,
        previousAttemptId: attempt ? null : previousAttemptId,
        awaitingRestart: !attempt || isPending(attempt),
        build,
        sandbox,
      });
      return true;
    } catch (error) {
      if (error instanceof PayloadFailure) return false;
      const code = applicationErrorOf(error)?.code;
      if (code === "FORBIDDEN" || code === "UNAUTHENTICATED") {
        setAuthorityRefused(true);
        return false;
      }
      setSubmitted({
        approvedBuildId,
        attemptId: null,
        previousAttemptId,
        awaitingRestart: true,
        build,
        sandbox,
      });
      return true;
    }
  };

  return {
    submitted,
    clearSubmission: () => {
      setSubmitted((current) => (current === submitted ? null : current));
    },
    requestPending: mutation.loading,
    refusal: authorityRefused
      ? t("sandboxes.releaseRequest.ownerOnly")
      : mutation.payloadError?.message,
    reset() {
      setAuthorityRefused(false);
      mutation.reset();
    },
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
  const latestMatches = latest?.approval.id === approvedBuildId;
  const useLatest = (!exact || !latestMatches) && (!submitted || latestMatches);
  const attempt = observed ?? (useLatest ? latest : null);
  const checking = submitted !== null && !exact;
  const statusMissing = submitted !== null && Boolean(exact) && !matched && !superseded;
  const pending =
    isPending(attempt) || (latest?.approval.id !== approvedBuildId && isPending(latest));
  const discover = useReleaseDiscovery(submitted);
  const polling =
    approvedBuildId !== null && (pending || (discover && (checking || statusMissing)));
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
    watchedBuild: watchedBuild(submitted, latest),
  };
}

function watchedBuild(
  submitted: Submission | null,
  latest: SandboxBuildReleaseAttemptFragment | null | undefined,
) {
  if (submitted) return { build: submitted.build, sandbox: submitted.sandbox };
  if (!isPending(latest)) return undefined;
  return {
    build: buildText(latest.approval.build.release, latest.approval.build.packages),
    sandbox: latest.approval.sandboxName,
  };
}

function useReleaseDiscovery(submitted: Submission | null) {
  const [expired, setExpired] = useState<Submission | null>(null);
  useEffect(() => {
    if (!submitted) return;
    const timer = setTimeout(() => setExpired(submitted), DISCOVERY_MS);
    return () => clearTimeout(timer);
  }, [submitted]);
  return submitted !== null && expired !== submitted;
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

function isPending<T extends Pick<SandboxBuildReleaseAttemptFragment, "phase">>(
  attempt: T | null | undefined,
): attempt is T & {
  phase: "RELEASE_REQUESTED" | "RELEASE_ACTIVATED";
} {
  return attempt?.phase === "RELEASE_REQUESTED" || attempt?.phase === "RELEASE_ACTIVATED";
}
