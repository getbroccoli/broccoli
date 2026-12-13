import { randomBytes, randomUUID } from "node:crypto";
import { expect, it, onTestFinished } from "vitest";
import { createLogger, startSimpleHttpServer } from "#test/support";

import {
  REVIEW_PEOPLE_PATH,
  REVIEW_SIGN_IN_PATH,
  sandboxCookiePrefix,
  type ReviewPeoplePage,
} from "../domain";
import { createBrowserReview } from "./browserReview";
import { createLogBuffer } from "./logBuffer";

const subject = { id: "aisha", name: "Aisha Begum", label: "Finance", sample: true };

it("withholds the previous subject when the preview binding changes during the read", async () => {
  const called = Promise.withResolvers<void>();
  const childReply = Promise.withResolvers<ReviewPeoplePage>();
  const preview = await candidateReview(() => {
    called.resolve();
    return childReply.promise;
  });

  const pending = preview.readStatus();
  try {
    expect(
      await Promise.race([called.promise.then(() => "child"), pending.then(() => "response")]),
    ).toBe("child");
    preview.signInOrdinarily();
    childReply.resolve({ people: [subject], nextAfter: null });
    expect((await pending).status).toBe(401);
    expect(preview.subjects).toEqual([{ query: subject.id, header: subject.id }]);
  } finally {
    childReply.resolve({ people: [], nextAfter: null });
  }
});

it("ignores a child person who does not match the bound candidate subject", async () => {
  const preview = await candidateReview(() =>
    Promise.resolve({
      people: [{ id: "rachel", name: "Rachel", label: "Manager", sample: true }],
      nextAfter: null,
    }),
  );

  const response = await preview.readStatus();

  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ kind: "CANDIDATE", person: null });
  expect(preview.subjects).toEqual([{ query: subject.id, header: subject.id }]);
});

it("keeps the candidate picker when its optional person lookup returns 503", async () => {
  const preview = await candidateReview(() => Promise.resolve(503));
  const response = await preview.readStatus();

  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    kind: "CANDIDATE",
    url: `https://live.test/sandbox-review/${preview.runId}`,
    person: null,
  });
});

it("refuses status when the child refuses the review session", async () => {
  const preview = await candidateReview(() => Promise.resolve(401));

  expect((await preview.readStatus()).status).toBe(401);
});

async function candidateReview(readPeople: () => Promise<ReviewPeoplePage | number>) {
  const run = {
    runId: randomUUID(),
    sandboxId: randomUUID(),
    slot: "AGENT" as const,
    origin: null,
    ownSite: false,
    candidate: true,
    credential: "run-credential",
    importMapHash: "fixture",
  };
  const sessionCookie = `${sandboxCookiePrefix(run.slot, run.runId, false)}.session_token=demo`;
  const subjects: Array<{ query: string | null; header: string | string[] | undefined }> = [];
  const child = await startSimpleHttpServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === REVIEW_SIGN_IN_PATH) {
      req.resume();
      res.writeHead(204, { "set-cookie": sessionCookie + "; Path=/; HttpOnly" }).end();
    } else if (url.pathname === REVIEW_PEOPLE_PATH && req.headers.cookie === sessionCookie) {
      subjects.push({
        query: url.searchParams.get("subject"),
        header: req.headers["x-sandbox-review-subject"],
      });
      void readPeople().then(
        (page) =>
          typeof page === "number"
            ? res.writeHead(page).end("{}")
            : res.writeHead(200).end(JSON.stringify(page)),
        () => res.destroy(),
      );
    } else {
      res.writeHead(404).end();
    }
  });
  onTestFinished(() => child.stop());
  const live = await startSimpleHttpServer((req, res) => {
    req.resume();
    switch (req.url) {
      case "/v1/run/review/exchange":
        res.writeHead(200).end(
          JSON.stringify({
            id: randomBytes(32).toString("base64url"),
            reviewId: randomBytes(32).toString("base64url"),
            ownerId: "owner",
            targetUserId: subject.id,
            kind: "OPEN",
            ticket: "review-ticket",
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
            liveOrigin: "https://live.test",
          }),
        );
        break;
      case "/v1/run/review/complete":
      case "/v1/run/review/check":
        res.writeHead(200).end("{}");
        break;
      default:
        res.writeHead(404).end("{}");
    }
  });
  onTestFinished(() => live.stop());
  const review = createBrowserReview({
    run,
    child: { port: Number(new URL(child.url).port), token: "child-token" },
    control: {
      async send({ path, method, body, signal }) {
        const answer = await fetch(live.url + path, { method, body: JSON.stringify(body), signal });
        return { status: answer.status, body: await answer.json() };
      },
    },
    logger: createLogger("silent"),
    logs: createLogBuffer(),
    serving: new AbortController().signal,
  });
  const runner = await startSimpleHttpServer((req, res) => {
    if (!review.route(req, res)) res.writeHead(404).end();
  });
  onTestFinished(() => runner.stop());
  const headers = { origin: runner.url, "sec-fetch-site": "same-origin" };
  const redeemed = await fetch(runner.url + "/api/sandbox-review/redeem", {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ handoff: randomBytes(32).toString("base64url") }),
  });
  expect(redeemed.status).toBe(200);
  await redeemed.text();
  const cookie = redeemed.headers
    .getSetCookie()
    .map((set) => set.split(";", 1)[0])
    .join("; ");
  return {
    runId: run.runId,
    subjects,
    readStatus: () =>
      fetch(runner.url + "/api/sandbox-review", { headers: { ...headers, cookie } }),
    signInOrdinarily: () => review.ordinarySignIn(cookie),
  };
}
