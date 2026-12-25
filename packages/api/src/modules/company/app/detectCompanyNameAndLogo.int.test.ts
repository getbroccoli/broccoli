import { companyService, expect, PNG as logo, SYSTEM, test } from "#test/support";

import { createLogger } from "../../../core/logger";

test("stores the brand name and logo found for the owner's domain", async ({ orm, seed }) => {
  const actor = await seed.owner();
  const domains: string[] = [];
  const company = companyService(orm, {
    brandLookup: (domain) => {
      domains.push(domain);
      return Promise.resolve({ name: "Example Labs", logo });
    },
  });

  await company.detectCompanyNameAndLogo(SYSTEM, {
    userId: actor.user!.userId,
    email: "owner@example.com",
  });

  const saved = await company.getCompany(actor);
  expect(domains).toEqual(["example.com"]);
  expect(saved.suggestedName).toBe("Example Labs");
  expect(saved.logoFileId).toEqual(expect.any(String));
  expect(await company.readLogo(actor, saved.logoFileId!)).not.toBeNull();
});

test("keeps the domain suggestion and no logo when no brand is found", async ({ orm, seed }) => {
  const actor = await seed.owner();
  const company = companyService(orm);

  await company.detectCompanyNameAndLogo(SYSTEM, {
    userId: actor.user!.userId,
    email: "owner@example.com",
  });

  expect(await company.getCompany(actor)).toEqual({
    name: null,
    suggestedName: "Example",
    logoFileId: null,
    currency: "GBP",
    chatgptPluginUrl: null,
    claudePluginUrl: null,
  });
});

test("does not look up a personal email domain", async ({ orm, seed }) => {
  const actor = await seed.owner({ email: "owner@gmail.com" });
  const domains: string[] = [];
  const company = companyService(orm, {
    brandLookup: (domain) => {
      domains.push(domain);
      return Promise.resolve(null);
    },
  });

  await company.detectCompanyNameAndLogo(SYSTEM, {
    userId: actor.user!.userId,
    email: "owner@gmail.com",
  });

  expect(domains).toEqual([]);
  expect(await company.getCompany(actor)).toEqual({
    name: null,
    suggestedName: null,
    logoFileId: null,
    currency: "GBP",
    chatgptPluginUrl: null,
    claudePluginUrl: null,
  });
});

test("logs a failed lookup and resolves without storing a brand", async ({ orm, seed }) => {
  const actor = await seed.owner();
  const logs: string[] = [];
  const logger = createLogger("warn", {
    write: (line) => {
      logs.push(line);
    },
  });
  const company = companyService(orm, {
    logger,
    brandLookup: () => Promise.reject(new Error("Brand service unavailable")),
  });

  await expect(
    company.detectCompanyNameAndLogo(SYSTEM, {
      userId: actor.user!.userId,
      email: "owner@example.com",
    }),
  ).resolves.toBeUndefined();

  expect(await company.getCompany(actor)).toEqual({
    name: null,
    suggestedName: "Example",
    logoFileId: null,
    currency: "GBP",
    chatgptPluginUrl: null,
    claudePluginUrl: null,
  });
  expect(logs.length).toBeGreaterThan(0);
});

test("does not restore a removed logo when owner setup is delivered again", async ({
  orm,
  seed,
}) => {
  const actor = await seed.owner();
  const owner = { userId: actor.user!.userId, email: "owner@example.com" };
  const company = companyService(orm, {
    brandLookup: () => Promise.resolve({ name: "Example Labs", logo }),
  });
  await company.detectCompanyNameAndLogo(SYSTEM, owner);
  const before = await company.getCompany(actor);
  expect(before.logoFileId).toEqual(expect.any(String));
  await company.removeLogo(actor);

  await company.detectCompanyNameAndLogo(SYSTEM, owner);

  expect((await company.getCompany(actor)).logoFileId).toBeNull();
  expect(await company.readLogo(actor, before.logoFileId!)).toBeNull();
});

test.for(["import", "owner", "done"] as const)(
  "does not look up the brand at the %s step",
  async (step, { orm, seed }) => {
    const actor = await seed.owner();
    await seed.setupStep(step);
    const domains: string[] = [];
    const company = companyService(orm, {
      brandLookup: (domain) => {
        domains.push(domain);
        return Promise.resolve({ name: "Acme Corp", logo });
      },
    });

    await company.detectCompanyNameAndLogo(SYSTEM, {
      userId: actor.user!.userId,
      email: "owner@example.com",
    });

    expect(domains).toEqual([]);
    expect((await company.getCompany(actor)).logoFileId).toBeNull();
  },
);
