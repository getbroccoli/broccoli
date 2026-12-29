// @module-tag slow
import {
  expect,
  preparedSandboxTest as test,
  sandboxGraphql,
  sandboxHost,
  sandboxRows,
  sandboxSignIn,
  signSandboxTicket,
} from "#test/support";

test("a reviewed switch replaces the owner's session with the selected demo person's session", async ({
  prepared,
  live,
}) => {
  const host = await sandboxHost(live, prepared);
  const ownerId = live.owner.user!.userId;
  const cookie = await ordinaryOwnerSession(host, prepared, ownerId);
  const userId = await demoUserId(host.databaseUrl, ownerId);
  const ticket = signSandboxTicket({ ...prepared, userId }, host.sandboxKey, new Date());

  const response = await reviewSignIn(
    host.url,
    { kind: "SWITCH", ticket },
    { authorization: "Bearer " + host.readoutToken, cookie },
  );
  expect(response.status).toBe(204);
  expect(response.headers.getSetCookie().length).toBe(1);
  const replacement = sessionCookie(response, prepared.runId);
  expect(await sandboxGraphql(host.url, "{ me { id isOwner } }", replacement)).toEqual({
    data: { me: { id: userId, isOwner: false } },
  });
  expect(await sandboxGraphql(host.url, "{ me { id } }", cookie)).toEqual({ data: { me: null } });
});

test("a fresh review Open signs the owner in after a switch retired their previous session", async ({
  prepared,
  live,
}) => {
  const now = new Date("2026-01-10T10:00:00Z");
  const host = await sandboxHost(live, prepared, { clock: () => now });
  const authorization = "Bearer " + host.readoutToken;
  const ownerId = live.owner.user!.userId;
  const ticketFor = (userId: string) =>
    signSandboxTicket({ ...prepared, userId }, host.sandboxKey, now);
  const opened = await reviewSignIn(
    host.url,
    { kind: "OPEN", ticket: ticketFor(ownerId) },
    { authorization },
  );
  expect(opened.status).toBe(204);
  const cookie = sessionCookie(opened, prepared.runId);
  const personId = await demoUserId(host.databaseUrl, ownerId);
  const switched = await reviewSignIn(
    host.url,
    { kind: "SWITCH", ticket: ticketFor(personId) },
    { authorization, cookie },
  );
  expect(switched.status).toBe(204);
  expect(await sandboxGraphql(host.url, "{ me { id } }", cookie)).toEqual({ data: { me: null } });

  const reopened = await reviewSignIn(
    host.url,
    { kind: "OPEN", ticket: ticketFor(ownerId) },
    { authorization, cookie },
  );
  expect(reopened.status).toBe(204);
  const recovered = sessionCookie(reopened, prepared.runId);
  expect(await sandboxGraphql(host.url, "{ me { id isOwner } }", recovered)).toEqual({
    data: { me: { id: ownerId, isOwner: true } },
  });
});

test.for(["a missing user", "a ticket expiring during the switch"])(
  "a reviewed switch refused for %s preserves the owner's session",
  async (reason, { prepared, live }) => {
    const issued = new Date("2026-01-10T10:00:00Z");
    let now = issued;
    const clockReadings: Date[] = [];
    const host = await sandboxHost(live, prepared, { clock: () => clockReadings.shift() ?? now });
    const ownerId = live.owner.user!.userId;
    const cookie = await ordinaryOwnerSession(host, prepared, ownerId, issued);
    const userId =
      reason === "a missing user" ? "absent-user" : await demoUserId(host.databaseUrl, ownerId);
    const ticket = signSandboxTicket({ ...prepared, userId }, host.sandboxKey, issued);
    if (reason === "a ticket expiring during the switch") {
      // Keep the ticket valid through session creation, then expire it before commit.
      clockReadings.push(...Array<Date>(5).fill(new Date("2026-01-10T10:01:59Z")));
      now = new Date("2026-01-10T10:02:01Z");
    }

    const response = await reviewSignIn(
      host.url,
      { kind: "SWITCH", ticket },
      { authorization: "Bearer " + host.readoutToken, cookie },
    );
    if (reason === "a missing user") {
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({
        message: "This sign-in link has expired or was already used.",
      });
      expect(response.headers.has("set-cookie")).toBe(false);
    }
    expect(await sandboxGraphql(host.url, "{ me { id } }", cookie)).toEqual({
      data: { me: { id: ownerId } },
    });
  },
);

test("the private review sign-in route is unavailable without its readout bearer", async ({
  prepared,
  live,
}) => {
  const host = await sandboxHost(live, prepared);
  const ticket = signSandboxTicket(
    { ...prepared, userId: live.owner.user!.userId },
    host.sandboxKey,
    new Date(),
  );
  const response = await reviewSignIn(host.url, { kind: "OPEN", ticket }, {});
  expect(response.status).toBe(404);
  expect(response.headers.has("set-cookie")).toBe(false);
});

async function demoUserId(databaseUrl: string, ownerId: string) {
  const [person] = await sandboxRows<{ user_id: string }>(
    databaseUrl,
    "select user_id from employees where is_demo and user_id <> $1 order by id limit 1",
    [ownerId],
  );
  return person!.user_id;
}

async function ordinaryOwnerSession(
  host: Awaited<ReturnType<typeof sandboxHost>>,
  prepared: { sandboxId: string; runId: string },
  ownerId: string,
  issued = new Date(),
) {
  const ticket = signSandboxTicket({ ...prepared, userId: ownerId }, host.sandboxKey, issued);
  const response = await sandboxSignIn(host.url, ticket);
  expect(response.status).toBe(303);
  return sessionCookie(response, prepared.runId);
}

function reviewSignIn(
  url: string,
  choice: { kind: "OPEN" | "SWITCH"; ticket: string },
  headers: Record<string, string>,
) {
  return fetch(new URL("/sandbox-readout/v1/review-sign-in", url), {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    redirect: "manual",
    body: JSON.stringify(choice),
  });
}

function sessionCookie(response: Response, runId: string) {
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith(`broccoli-sandbox-agent-${runId}.session_token=`));
  expect(Boolean(cookie)).toBe(true);
  return cookie!.split(";", 1)[0]!;
}
