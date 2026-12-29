import { sql } from "drizzle-orm";
import { onTestFinished } from "vitest";

import {
  actingAs,
  aiSettings,
  expect,
  EMPLOYEE,
  OWNER,
  SETUP_HOLDER,
  SYSTEM,
  startFakeHttpServer,
  test,
  TEST_SECRET_BOX,
} from "#test/support";

test("refuses saving AI settings while acting as another employee", async ({ orm, seed }) => {
  const employee = await seed.employee();
  const acting = actingAs(orm, { actor: OWNER, employeeId: employee.id });

  await expect(aiSettings(orm).save(acting, { source: "broccoli_ai" })).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});

test.for([OWNER, SETUP_HOLDER, SYSTEM])(
  "reads Broccoli AI on a new self-hosted instance with setup access",
  async (ctx, { orm, transact }) => {
    expect(await transact((tx) => aiSettings(orm).originalFileReader.readSource(ctx, tx))).toBe(
      "broccoli_ai",
    );
    expect(await aiSettings(orm).read(ctx)).toEqual({ source: "broccoli_ai", openRouterKey: null });
  },
);

test("reads the environment key and its origin when no source is chosen", async ({
  orm,
  transact,
}) => {
  const settings = aiSettings(orm, { environmentKey: "environment-key" });

  expect(await transact((tx) => settings.originalFileReader.readSource(OWNER, tx))).toBe(
    "openrouter",
  );
  expect(await settings.read(OWNER)).toEqual({
    source: "openrouter",
    openRouterKey: { key: "environment-key", origin: "environment" },
  });
});

test("reads the saved source and key before the environment default", async ({
  orm,
  seed,
  transact,
}) => {
  await seed.aiSource("broccoli_ai", "saved-key");
  const settings = aiSettings(orm, { environmentKey: "environment-key" });

  expect(await transact((tx) => settings.originalFileReader.readSource(OWNER, tx))).toBe(
    "broccoli_ai",
  );
  expect(await settings.read(OWNER)).toEqual({
    source: "broccoli_ai",
    openRouterKey: { key: "saved-key", origin: "saved" },
  });
});

test("reports no AI choice on a managed instance", async ({ orm, seed, transact }) => {
  await seed.aiSource("broccoli_ai", "saved-key");
  const settings = aiSettings(orm, { mode: "managed" });

  expect(await transact((tx) => settings.originalFileReader.readSource(OWNER, tx))).toBeNull();
  expect(await settings.read(OWNER)).toBeNull();
});

test.for(["self_hosted", "managed"] as const)(
  "refuses an employee reading the AI choice in %s mode",
  async (mode, { orm, fakeDecisions }) => {
    const settings = aiSettings(orm, { mode, url: fakeDecisions.url });

    await expect(settings.read(EMPLOYEE)).rejects.toMatchObject({
      name: "ApplicationError",
      code: "FORBIDDEN",
    });
    expect(fakeDecisions.httpRequests()).toEqual([]);
  },
);

test.for(["broccoli_ai", "openrouter"] as const)(
  "refuses an employee choosing %s before contacting providers or saving",
  async (source, { orm, fakeDecisions }) => {
    const settings = aiSettings(orm, { url: fakeDecisions.url });

    await expect(
      settings.save(EMPLOYEE, { source, openRouterKey: "given-key" }),
    ).rejects.toMatchObject({
      name: "ApplicationError",
      code: "FORBIDDEN",
    });
    expect(fakeDecisions.httpRequests()).toEqual([]);
    expect(await settings.read(OWNER)).toEqual({ source: "broccoli_ai", openRouterKey: null });
  },
);

test.for(["broccoli_ai", "openrouter"] as const)(
  "refuses a managed choice of %s without contacting providers or saving",
  async (source, { orm, seed, fakeDecisions }) => {
    await seed.aiSource("openrouter", "saved-key");
    const settings = aiSettings(orm, { mode: "managed", url: fakeDecisions.url });

    await expect(
      settings.save(OWNER, { source, openRouterKey: "given-key" }),
    ).rejects.toMatchObject({
      name: "ApplicationError",
      code: "CONFLICT",
    });
    expect(fakeDecisions.httpRequests()).toEqual([]);
    expect(await aiSettings(orm).read(OWNER)).toEqual({
      source: "openrouter",
      openRouterKey: { key: "saved-key", origin: "saved" },
    });
  },
);

test("checks and saves the trimmed replacement before returning the current AI", async ({
  orm,
  seed,
  fakeDecisions,
}) => {
  await seed.aiSource("broccoli_ai", "old-key");
  fakeDecisions.acceptKey("replacement-key");
  const settings = aiSettings(orm, { url: fakeDecisions.url, environmentKey: "environment-key" });

  const ai = await settings.save(OWNER, {
    source: "openrouter",
    openRouterKey: "  replacement-key \n",
  });

  expect(fakeDecisions.httpRequests()).toMatchObject([
    { path: "/v1/key", headers: { authorization: "Bearer replacement-key" } },
  ]);
  expect(ai).toEqual({
    source: "openrouter",
    openRouterKey: { key: "replacement-key", origin: "saved" },
  });
  expect(await settings.read(OWNER)).toEqual(ai);
});

test("encrypts the saved key at rest", async ({ orm, fakeDecisions }) => {
  fakeDecisions.acceptKey("saved-key");
  const settings = aiSettings(orm, { url: fakeDecisions.url });

  await settings.save(OWNER, { source: "openrouter", openRouterKey: "saved-key" });

  const { rows } = await orm.execute<{ encrypted_openrouter_key: string }>(
    sql`select encrypted_openrouter_key from instance`,
  );
  const encrypted = rows[0]!.encrypted_openrouter_key;
  expect(encrypted).not.toBe("saved-key");
  expect(TEST_SECRET_BOX.decrypt(encrypted)).toBe("saved-key");
});

test.for([undefined, null, " \n "])(
  "requires an OpenRouter key when none is available (%s)",
  async (openRouterKey, { orm, fakeDecisions }) => {
    const settings = aiSettings(orm, { url: fakeDecisions.url });

    await expect(
      settings.save(OWNER, { source: "openrouter", openRouterKey }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "openRouterKey", code: "required" }],
    });
    expect(fakeDecisions.httpRequests()).toEqual([]);
    expect(await settings.read(OWNER)).toEqual({ source: "broccoli_ai", openRouterKey: null });
  },
);

test.for([undefined, null, " \n "])(
  "checks the saved key before the environment key without a replacement (%s)",
  async (openRouterKey, { orm, seed, fakeDecisions }) => {
    await seed.aiSource("broccoli_ai", "saved-key");
    fakeDecisions.acceptKey("saved-key");
    const settings = aiSettings(orm, { url: fakeDecisions.url, environmentKey: "environment-key" });

    const ai = await settings.save(OWNER, { source: "openrouter", openRouterKey });

    expect(fakeDecisions.httpRequests()).toMatchObject([
      { path: "/v1/key", headers: { authorization: "Bearer saved-key" } },
    ]);
    expect(ai).toEqual({
      source: "openrouter",
      openRouterKey: { key: "saved-key", origin: "saved" },
    });
    expect(await settings.read(OWNER)).toEqual(ai);
  },
);

test("checks the environment key without saving a copy", async ({ orm, fakeDecisions }) => {
  fakeDecisions.acceptKey("environment-key");
  const settings = aiSettings(orm, { url: fakeDecisions.url, environmentKey: "environment-key" });

  const ai = await settings.save(OWNER, { source: "openrouter" });

  expect(fakeDecisions.httpRequests()).toMatchObject([
    { path: "/v1/key", headers: { authorization: "Bearer environment-key" } },
  ]);
  expect(ai).toEqual({
    source: "openrouter",
    openRouterKey: { key: "environment-key", origin: "environment" },
  });
  expect(await settings.read(OWNER)).toEqual(ai);
  expect(await aiSettings(orm).read(OWNER)).toEqual({ source: "openrouter", openRouterKey: null });
});

test("keeps settings when a key is rejected", async ({ orm, seed, fakeDecisions }) => {
  await seed.aiSource("broccoli_ai", "saved-key");
  const settings = aiSettings(orm, { url: fakeDecisions.url });
  const before = await settings.read(OWNER);

  await expect(
    settings.save(OWNER, { source: "openrouter", openRouterKey: "rejected-key" }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "openRouterKey", code: "rejected" }],
  });
  expect(await settings.read(OWNER)).toEqual(before);
});

test("reports a retryable OpenRouter failure without saving the choice", async ({ orm, seed }) => {
  await seed.aiSource("broccoli_ai", "saved-key");
  const provider = await startFakeHttpServer(() => ({ status: 503 }));
  onTestFinished(() => provider.stop());
  const settings = aiSettings(orm, { url: provider.url });
  const before = await settings.read(OWNER);

  await expect(
    settings.save(OWNER, { source: "openrouter", openRouterKey: "given-key" }),
  ).rejects.toMatchObject({ code: "UNAVAILABLE" });
  expect(provider.paths).toEqual(["/v1/key"]);
  expect(await settings.read(OWNER)).toEqual(before);
});

test.for([OWNER, SETUP_HOLDER, SYSTEM])(
  "prepares Broccoli AI and keeps the saved key for setup access",
  async (ctx, { orm, seed, fakeDecisions }) => {
    await seed.aiSource("openrouter", "saved-key");
    const settings = aiSettings(orm, { url: fakeDecisions.url });

    const ai = await settings.save(ctx, { source: "broccoli_ai" });

    expect(fakeDecisions.httpRequests()).toMatchObject([{ path: "/v1/tokens" }]);
    expect(ai).toEqual({
      source: "broccoli_ai",
      openRouterKey: { key: "saved-key", origin: "saved" },
    });
    expect(await settings.read(OWNER)).toEqual(ai);
  },
);

test("keeps settings when free use is refused", async ({ orm, seed, fakeDecisions }) => {
  await seed.aiSource("openrouter", "saved-key");
  fakeDecisions.refuseTokens(429, "free_period_used");
  const settings = aiSettings(orm, { url: fakeDecisions.url });
  const before = await settings.read(OWNER);

  await expect(settings.save(OWNER, { source: "broccoli_ai" })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "source", code: "free_period_used" }],
  });
  expect(await settings.read(OWNER)).toEqual(before);
});

test.for([403, 503])(
  "reports other Broccoli AI failures as unavailable (HTTP %s)",
  async (status, { orm, seed, fakeDecisions }) => {
    await seed.aiSource("openrouter", "saved-key");
    fakeDecisions.refuseTokens(status, "service_unavailable");
    const settings = aiSettings(orm, { url: fakeDecisions.url });
    const before = await settings.read(OWNER);

    await expect(settings.save(OWNER, { source: "broccoli_ai" })).rejects.toMatchObject({
      code: "UNAVAILABLE",
    });
    expect(await settings.read(OWNER)).toEqual(before);
  },
);

test.for(["owner", "ready"] as const)(
  "saves an AI that can't be reached once the import is approved (%s)",
  async (step, { orm, seed }) => {
    await seed.aiSource("external_agent", "saved-key");
    await seed.setupStep(step);
    const settings = aiSettings(orm);

    expect((await settings.save(OWNER, { source: "broccoli_ai" })).source).toBe("broccoli_ai");
    expect((await settings.save(OWNER, { source: "openrouter" })).source).toBe("openrouter");
  },
);

test("still checks a new OpenRouter key once the import is approved", async ({
  orm,
  seed,
  fakeDecisions,
}) => {
  await seed.setupStep("owner");
  const settings = aiSettings(orm, { url: fakeDecisions.url });

  await expect(settings.save(OWNER, { source: "openrouter" })).rejects.toMatchObject({
    fieldErrors: [{ field: "openRouterKey", code: "required" }],
  });
  await expect(
    settings.save(OWNER, { source: "openrouter", openRouterKey: "rejected-key" }),
  ).rejects.toMatchObject({ fieldErrors: [{ field: "openRouterKey", code: "rejected" }] });
});
