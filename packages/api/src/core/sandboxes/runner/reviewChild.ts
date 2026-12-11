import { request } from "node:http";

import {
  MAX_READOUT_PAGE_BYTES,
  REVIEW_APP_MENU_PATH,
  REVIEW_CALL_TIMEOUT_MS,
  REVIEW_PEOPLE_PATH,
  REVIEW_SIGN_IN_PATH,
  reviewAppMenuPage,
  reviewPeoplePage,
  reviewPeopleParams,
  type ReviewExchangeReply,
  type ReviewPeopleQuery,
} from "../domain";
import { getJson } from "../helpers";

interface ReviewChild {
  port: number;
  token: string;
}

export class ReviewSessionRefused extends Error {}

export async function readChildReviewPeople(
  child: ReviewChild,
  query: ReviewPeopleQuery,
  signal: AbortSignal,
  session?: { cookie: string; userId: string },
) {
  const { status, body } = await getJson({
    port: child.port,
    path: `${REVIEW_PEOPLE_PATH}?${reviewPeopleParams(query).toString()}`,
    bearer: child.token,
    headers: session
      ? { cookie: session.cookie, "x-sandbox-review-subject": session.userId }
      : undefined,
    timeoutMs: REVIEW_CALL_TIMEOUT_MS,
    signal,
    maxBytes: MAX_READOUT_PAGE_BYTES,
  });
  if (status === 401 && session) throw new ReviewSessionRefused();
  if (status !== 200) throw new Error("Sandbox people unavailable");
  return reviewPeoplePage.parse(body);
}

export async function readChildAppMenu(child: ReviewChild, signal: AbortSignal) {
  const { status, body } = await getJson({
    port: child.port,
    path: REVIEW_APP_MENU_PATH,
    bearer: child.token,
    timeoutMs: REVIEW_CALL_TIMEOUT_MS,
    signal,
    maxBytes: MAX_READOUT_PAGE_BYTES,
  });
  if (status !== 200) throw new Error("Sandbox menu unavailable");
  return reviewAppMenuPage.parse(body);
}

/** Performs one exchange at the pinned child on loopback. A missing reply may have committed. */
export function exchangeChildSession(
  child: ReviewChild,
  { ticket, kind }: ReviewExchangeReply,
  priorCookie: string | undefined,
  signal: AbortSignal,
): Promise<{ status: number; cookies: string[] }> {
  const payload = JSON.stringify({ ticket, kind });
  return new Promise((resolve, reject) => {
    const call = request(
      {
        host: "127.0.0.1",
        port: child.port,
        method: "POST",
        path: REVIEW_SIGN_IN_PATH,
        signal,
        headers: {
          authorization: `Bearer ${child.token}`,
          "content-type": "application/json",
          "content-length": Buffer.byteLength(payload),
          ...(priorCookie ? { cookie: priorCookie } : {}),
        },
      },
      (reply) => {
        reply.on("error", reject);
        reply.on("end", () =>
          resolve({
            status: reply.statusCode ?? 0,
            cookies: reply.headers["set-cookie"] ?? [],
          }),
        );
        reply.resume();
      },
    );
    call.on("error", reject);
    call.end(payload);
  });
}
