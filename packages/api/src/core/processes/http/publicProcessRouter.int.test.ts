import express from "express";
import { onTestFinished } from "vitest";
import { sql, type Orm } from "@getbroccoli/sdk/db";

import {
  expect,
  EXAMPLE_RECORD,
  fileStorage,
  PNG,
  recordHistory,
  publicProcessFixture,
  requestValues,
  startSimpleHttpServer,
  test,
} from "#test/support";

test("issues a visitor token and returns the first public page", async ({ orm }) => {
  const api = await serve(orm);
  const response = await api.start();
  expect(response.status).toBe(201);
  expect(await response.json()).toMatchObject({
    visitorToken: expect.stringMatching(/.+/) as unknown,
    screenRun: {
      id: expect.any(String) as unknown,
      page: {
        visit: 1,
        stepKey: "request",
        title: "Request",
        spec: { root: "page" },
        state: expect.any(Object) as unknown,
      },
    },
  });
});

test("returns only the company name and public logo URL when a visitor starts", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  const api = await serve(orm);
  await api.company.update(owner, { name: "Acme Corp" });
  const { logoFileId } = await api.company.saveLogo(owner, PNG);

  const response = await api.start();

  expect(response.status).toBe(201);
  const body = (await response.json()) as { company: unknown };
  expect(body.company).toEqual({
    name: "Acme Corp",
    logoUrl: `/api/public-processes/example/request/logo/${logoFileId}`,
  });
});

test("returns null name and logo URL when the company has neither", async ({ orm }) => {
  const api = await serve(orm);

  const response = await api.start();

  expect(response.status).toBe(201);
  const body = (await response.json()) as { company: unknown };
  expect(body.company).toEqual({ name: null, logoUrl: null });
});

test("serves the current logo's stored bytes and image type without a session", async ({
  orm,
  seed,
}) => {
  const owner = await seed.owner();
  const api = await serve(orm);
  const { logoFileId } = await api.company.saveLogo(owner, PNG);
  const logo = await fileStorage.readFile(orm, logoFileId!);

  const response = await fetch(
    `${api.url}/api/public-processes/example/request/logo/${logoFileId}`,
  );

  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe(logo!.mimeType);
  expect(Buffer.from(await response.arrayBuffer())).toEqual(logo!.content);
});

test("returns 404 for a stored file other than the current company logo", async ({ orm, seed }) => {
  const owner = await seed.owner();
  const api = await serve(orm);
  await api.company.saveLogo(owner, PNG);
  const otherId = await fileStorage.storeFile(orm, { mimeType: "image/png", content: PNG });

  const response = await fetch(`${api.url}/api/public-processes/example/request/logo/${otherId}`);

  expect(response.status).toBe(404);
});

test("limits the managed address after a start and a result, leaving another address through", async ({
  orm,
}) => {
  const api = await serve(orm);
  const { visitorToken, screenRun } = await opened(await api.start(first));
  expect((await api.send(screenRun.id, { ...result, visitorToken }, first)).status).toBe(200);
  expect((await api.start(first)).status).toBe(429);
  expect((await api.start(second)).status).toBe(201);
});

test("lets a visitor send after starting and reading the company logo", async ({ orm, seed }) => {
  const api = await serve(orm, "self_hosted");
  const { logoFileId } = await api.company.saveLogo(await seed.owner(), PNG);
  const { visitorToken, screenRun } = await opened(await api.start());

  const logo = await fetch(`${api.url}/api/public-processes/example/request/logo/${logoFileId}`);
  expect(logo.status).toBe(200);
  const sent = await api.send(screenRun.id, { ...result, visitorToken });

  expect(sent.status).toBe(200);
});

test.for([
  { limit: "process", held: ["request", "request", "request"], next: "request" },
  { limit: "shared", held: ["request", "request", "request", "shared", "shared"], next: "shared" },
])(
  "refuses a start beyond the $limit limit while requests are in flight",
  async ({ limit, held, next }, { orm }) => {
    const gates = held.map(() => Promise.withResolvers<void>());
    const entered = Promise.withResolvers<void>();
    let count = 0;
    const api = await serve(orm, "managed", {
      limits: { requestsPerAddressPerMinute: 30, requestsPerProcessPerMinute: 300 },
      beforeFrame: async () => {
        const gate = gates[count++];
        if (count === held.length) entered.resolve();
        await gate?.promise;
      },
    });
    const starts = held.map((key) => api.start(undefined, key));
    try {
      await Promise.race([entered.promise, ...starts]);
      expect(count).toBe(held.length);
      const response = await api.start(undefined, next);
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: { code: "UNAVAILABLE", message: "Too many requests are going: try again shortly." },
      });
      if (limit === "process") {
        expect((await api.start(undefined, "shared")).status).toBe(201);
      } else {
        gates[0]!.resolve();
        expect((await Promise.race(starts)).status).toBe(201);
        expect((await api.start(undefined, next)).status).toBe(201);
      }
    } finally {
      for (const gate of gates) gate.resolve();
      await Promise.all(starts);
    }
  },
);

test("limits the fourth managed request to one process across three addresses", async ({ orm }) => {
  const api = await serve(orm);
  expect((await api.start(first)).status).toBe(201);
  expect((await api.start(second)).status).toBe(201);
  expect((await api.start(third)).status).toBe(201);
  expect((await api.start(third)).status).toBe(429);
});

test("keeps a managed address's allowance separate for each public process", async ({ orm }) => {
  const api = await serve(orm);
  expect((await api.start(first)).status).toBe(201);
  expect((await api.start(first)).status).toBe(201);
  expect((await api.start(first)).status).toBe(429);
  expect((await api.start(first, "shared")).status).toBe(201);
});

test("counts managed IPv6 addresses by their first 64 bits", async ({ orm }) => {
  const api = await serve(orm);
  expect((await api.start("2001:db8::1")).status).toBe(201);
  expect((await api.start("2001:db8::2")).status).toBe(201);
  expect((await api.start("2001:db8::2")).status).toBe(429);
  expect((await api.start("2001:db8:0:1::1")).status).toBe(201);
});

test("counts missing and invalid managed addresses together", async ({ orm }) => {
  const api = await serve(orm);
  expect((await api.start()).status).toBe(201);
  expect((await api.start("not-an-ip")).status).toBe(201);
  expect((await api.start("203.0.113.5, 198.51.100.7")).status).toBe(429);
});

test("counts self-hosted requests by socket address regardless of address headers", async ({
  orm,
}) => {
  const api = await serve(orm, "self_hosted");
  expect((await api.start(first, "request", first)).status).toBe(201);
  expect((await api.start(second, "request", second)).status).toBe(201);
  expect((await api.start(third, "request", third)).status).toBe(429);
});

test("refuses a result sent in an unsupported JSON charset", async ({ orm }) => {
  const api = await serve(orm);
  const { screenRun, visitorToken } = await opened(await api.start());
  const response = await fetch(
    `${api.url}/api/public-processes/example/request/screen-runs/${screenRun.id}/results`,
    {
      method: "POST",
      headers: { "content-type": "application/json; charset=latin1" },
      body: JSON.stringify({ ...result, visitorToken }),
    },
  );
  expect(response.status).toBe(415);
  expect(await response.json()).toEqual({
    error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "The form could not be sent." },
  });
});

test("refuses a result body over 32 KiB", async ({ orm }) => {
  const api = await serve(orm);
  const { visitorToken, screenRun } = await opened(await api.start());
  const response = await api.send(screenRun.id, {
    ...result,
    visitorToken,
    state: { request: { ...requestValues, details: "x".repeat(32 * 1024) } },
  });
  expect(response.status).toBe(413);
});

test("refuses a filled honeypot without storing the run or its action", async ({ orm }) => {
  const api = await serve(orm);
  const { visitorToken, screenRun } = await opened(await api.start());
  const response = await api.send(screenRun.id, { ...result, visitorToken, website: "filled" });
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({
    error: { code: "INVALID_INPUT", message: "The form could not be sent." },
  });
  const runs = await orm.execute(sql`select id from process_runs where id = ${screenRun.id}`);
  expect(runs.rows).toEqual([]);
  expect((await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {})).edges).toEqual([]);
});

test("hides a run from a result carrying another visitor's token", async ({ orm }) => {
  const api = await serve(orm);
  const { screenRun } = await opened(await api.start(first));
  const other = await opened(await api.start(second));
  const response = await api.send(
    screenRun.id,
    { ...result, visitorToken: other.visitorToken },
    second,
  );
  expect(response.status).toBe(404);
  expect(await response.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
});

test.for([{}, { visitorToken: "unknown" }])(
  "hides the run when the result has no issued token (%j)",
  async (token, { orm }) => {
    const api = await serve(orm);
    const { screenRun } = await opened(await api.start());
    const response = await api.send(screenRun.id, { ...result, ...token });
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  },
);

test.for([
  { key: "request", ancestors: "https://acme.example https://forms.acme.example" },
  { key: "shared", ancestors: "'none'" },
  { key: "missing", ancestors: "'none'" },
  { key: "internal", ancestors: "'none'" },
])(
  "passes the public link for $key to the web app with its framing policy",
  async ({ key, ancestors }, { orm }) => {
    const api = await serve(orm);
    const response = await fetch(`${api.url}/f/example/${key}`);
    expect(response.status).toBe(204);
    expect(response.headers.get("content-security-policy")).toBe(`frame-ancestors ${ancestors}`);
  },
);

test.for(["/f/example/request/extra", "/f/example"])(
  "denies framing for %s",
  async (path, { orm }) => {
    const api = await serve(orm);
    const response = await fetch(api.url + path);
    expect(response.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
  },
);

const first = "192.0.2.1";
const second = "192.0.2.2";
const third = "192.0.2.3";
const result = { visit: 1, result: "send", state: { request: requestValues }, website: "" };

async function serve(
  orm: Orm,
  mode: "self_hosted" | "managed" = "managed",
  options?: Parameters<typeof publicProcessFixture>[1],
) {
  const { company, router } = publicProcessFixture(orm, options);
  const app = express()
    .use(router(mode))
    .use((_req, res) => res.sendStatus(204));
  const server = await startSimpleHttpServer(app);
  onTestFinished(server.stop);
  const post = (path: string, body: unknown, address?: string, forwarded?: string) =>
    fetch(`${server.url}/api/public-processes/example/${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(address && { "x-broccoli-client-addr": address }),
        ...(forwarded && { "x-forwarded-for": forwarded }),
      },
      body: JSON.stringify(body),
    });
  return {
    url: server.url,
    company,
    start: (address?: string, key = "request", forwarded?: string) =>
      post(`${key}/screen-runs`, {}, address, forwarded),
    send: (id: string, body: unknown, address?: string) =>
      post(`request/screen-runs/${id}/results`, body, address),
  };
}

async function opened(response: Response) {
  expect(response.status).toBe(201);
  return (await response.json()) as { visitorToken: string; screenRun: { id: string } };
}
