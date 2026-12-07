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

import {
  buildText,
  releaseReadinessAction,
  selectReleaseAttempt,
  shouldPollReleaseStatus,
  watchReleaseAttempt,
} from "./sandboxText";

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
  const { submitted, clearSubmission, pinSubmission, ...request } = useReleaseRequest();
  const [observation, setObservation] = useState({
    id: null as string | null,
    attempt: null as SandboxBuildReleaseAttemptFragment | null,
  });
  const observer = observation.attempt;
  if (!submitted && !observer && isPending(latest) && latest.id !== observation.id) {
    setObservation({ id: latest.id, attempt: latest });
  }
  const { matched, ...status } = useReleaseReadback(latest, submitted, observer);
  if (submitted?.attemptId === null && matched) pinSubmission(matched.id);
  const refresh = async () => {
    await refreshApprovals();
    if (matched && !isPending(matched)) {
      clearSubmission();
      setObservation((current) =>
        current.attempt === observer ? { ...current, attempt: null } : current,
      );
    }
  };
  useReleaseCompletion(matched, submitted?.awaitingRestart !== false, refresh);
  return { ...status, ...request, refresh, busy: status.busy || request.requestPending };
}

function useReleaseRequest() {
  const [submitted, setSubmitted] = useState<Submission | null>(null);
  const [release, mutation] = usePayloadMutation(ReleaseSandboxBuildDocument);

  const confirm = async ({
    approvedBuildId,
    previousAttemptId,
    build,
    sandbox,
  }: Pick<Submission, "approvedBuildId" | "previousAttemptId" | "build" | "sandbox">) => {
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
      if (isAuthorityRefusal(error)) return false;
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
    pinSubmission: (attemptId: string) => {
      setSubmitted((current) =>
        current === submitted && current
          ? { ...current, attemptId, previousAttemptId: null }
          : current,
      );
    },
    requestPending: mutation.loading,
    refusal: isAuthorityRefusal(mutation.error)
      ? t("sandboxes.releaseRequest.ownerOnly")
      : mutation.payloadError?.message,
    reset: mutation.reset,
    confirm,
  };
}

function isAuthorityRefusal(error: unknown) {
  const code = applicationErrorOf(error)?.code;
  return code === "FORBIDDEN" || code === "UNAUTHENTICATED";
}

function useReleaseReadback(
  latest: SandboxBuildReleaseAttemptFragment | null | undefined,
  submitted: Submission | null,
  observer: SandboxBuildReleaseAttemptFragment | null,
) {
  const approvedBuildId = submitted?.approvedBuildId ?? observer?.approval.id ?? null;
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
  const { attempt: matched, superseded } =
    submitted || !observer
      ? selectReleaseAttempt(exact?.releaseAttempt, submitted)
      : watchReleaseAttempt(observer, exact?.releaseAttempt);
  const known = submitted
    ? submitted.attemptId !== null && submitted.awaitingRestart
    : Boolean(observer);
  const checking = approvedBuildId !== null && !exact;
  const statusMissing = approvedBuildId !== null && Boolean(exact) && !matched && !superseded;
  const pending = isPending(matched) || (known && !matched && !superseded);
  const discovering = useReleaseDiscovery(submitted?.attemptId === null ? submitted : null);
  const polling =
    approvedBuildId !== null &&
    shouldPollReleaseStatus({
      knownPending: pending,
      discovering,
      missing: checking || statusMissing,
    });
  useStatusPolling(polling, status.startPolling, status.stopPolling);

  return {
    attempt:
      approvedBuildId === null ? latest : (matched ?? (!submitted && !exact ? observer : null)),
    busy: pending || checking || (isPending(latest) && latest.id !== matched?.id),
    checking,
    statusUnavailable: approvedBuildId !== null && Boolean(status.error),
    statusMissing,
    checkStatus: () => void status.refetch().catch(() => undefined),
    matched,
    superseded,
    watchedBuild: watchedBuild(submitted, observer),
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
  const { data, error, loading, startPolling, stopPolling } = useQuery(
    SandboxReleaseReadinessDocument,
    checkReady ? { fetchPolicy: "no-cache" } : skipToken,
  );
  const action =
    attempt && checkReady
      ? releaseReadinessAction(attempt, { data: data?.sandboxes, error, loading })
      : "finish";
  useStatusPolling(action === "retry-readiness", startPolling, stopPolling);
  useEffect(() => {
    if (
      !attempt ||
      isPending(attempt) ||
      completed.current === attempt.id ||
      action === "wait" ||
      action === "retry-readiness"
    )
      return;
    completed.current = attempt.id;
    if (action === "reload") {
      window.location.reload();
    } else {
      void refreshApprovals().catch(() => undefined);
    }
  }, [action, attempt, refreshApprovals]);
}

function useStatusPolling(
  enabled: boolean,
  startPolling: (ms: number) => void,
  stopPolling: () => void,
) {
  useEffect(() => {
    if (!enabled) return;
    startPolling(POLL_MS);
    return stopPolling;
  }, [enabled, startPolling, stopPolling]);
}

function isPending<T extends Pick<SandboxBuildReleaseAttemptFragment, "phase">>(
  attempt: T | null | undefined,
): attempt is T & {
  phase: "RELEASE_REQUESTED" | "RELEASE_ACTIVATED";
} {
  return attempt?.phase === "RELEASE_REQUESTED" || attempt?.phase === "RELEASE_ACTIVATED";
}
