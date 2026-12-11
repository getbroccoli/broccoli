import type { Logger } from "@getbroccoli/sdk";

import {
  fitMailPage,
  type LogPage,
  type MailPage,
  parseReviewPeopleParams,
  readMailQuery,
  REVIEW_CALL_TIMEOUT_MS,
  type ReviewAppMenuPage,
  type ReviewPeoplePage,
} from "../domain";
import type { ReadoutRun } from "./runReadout";

export type ReadoutReply = { status: number; body: unknown };

/** The run's mail for its runner, refused as a bad query or a failed read. */
export async function readMailPage(
  run: ReadoutRun | null,
  runId: string,
  params: URLSearchParams,
  signal: AbortSignal,
  logger: Logger,
): Promise<ReadoutReply> {
  const mailQuery = readMailQuery(params);
  if (!mailQuery) return { status: 400, body: {} };
  if (run?.runId !== runId) return { status: 404, body: {} };
  const page = await run.readMail(mailQuery, signal).then(fitMailPage, () => null);
  if (!page) {
    if (!signal.aborted) logger.warn({ runId }, "Sandbox mail readout failed");
    return { status: 502, body: {} };
  }
  return checked(run, "mail", page, logger, signal);
}

/** The run's people, read only while live still has the run ready. */
export async function readReviewPage(
  run: ReadoutRun,
  params: URLSearchParams,
  signal: AbortSignal,
  logger: Logger,
): Promise<ReadoutReply> {
  const parsed = parseReviewPeopleParams(params);
  if (!parsed.success) return { status: 400, body: {} };
  if (
    signal.aborted ||
    (await run.checkRun(reviewCheckSignal(signal))) !== "RUN_READY" ||
    signal.aborted
  ) {
    return { status: 404, body: {} };
  }
  const page = await run.readPeople(parsed.data, signal).catch(() => null);
  return page && !signal.aborted
    ? checked(run, "review-people", page, logger, signal)
    : { status: 502, body: {} };
}

/** The run's app menu paths, which live diffs with its own to choose where a preview opens. */
export async function readAppMenuPage(
  run: ReadoutRun,
  signal: AbortSignal,
  logger: Logger,
): Promise<ReadoutReply> {
  const page = await run.readAppMenu(signal).catch(() => null);
  if (!page) {
    if (!signal.aborted) logger.warn({ runId: run.runId }, "Sandbox menu readout failed");
    return { status: 502, body: {} };
  }
  return checked(run, "app-menu", page, logger, signal);
}

/** Sends `page` only if live still has the run, under its own credential, as ready. */
export async function checked(
  run: ReadoutRun,
  route: "logs" | "mail" | "review-people" | "app-menu",
  page: LogPage | MailPage | ReviewPeoplePage | ReviewAppMenuPage,
  logger: Logger,
  signal: AbortSignal,
): Promise<ReadoutReply> {
  const check = await run.checkRun(reviewCheckSignal(signal));
  switch (check) {
    case "RUN_READY": {
      logger.info({ runId: run.runId, route, count: itemCountOf(page) }, "Sandbox readout served");
      return { status: 200, body: page };
    }
    case "RUN_REVOKED":
      logger.warn({ route, status: 404 }, "Sandbox readout refused");
      return { status: 404, body: {} };
    case "RUN_NOT_READY":
      return { status: 404, body: {} };
    case "LIVE_UNREACHABLE":
      return { status: 503, body: {} };
  }
}

function reviewCheckSignal(signal: AbortSignal): AbortSignal {
  return AbortSignal.any([signal, AbortSignal.timeout(REVIEW_CALL_TIMEOUT_MS)]);
}

function itemCountOf(page: LogPage | MailPage | ReviewPeoplePage | ReviewAppMenuPage): number {
  if ("entries" in page) return page.entries.length;
  if ("mail" in page) return page.mail.length;
  if ("people" in page) return page.people.length;
  return page.paths.length;
}
