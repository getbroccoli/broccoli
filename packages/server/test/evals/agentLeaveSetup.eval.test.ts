import { sql } from "drizzle-orm";
import { todayInLondon } from "@getbroccoli/sdk/dates";
import { onTestFinished } from "vitest";

import {
  connectDatabase,
  createBrowser,
  createLogger,
  expect,
  seedCurrentAnnualLeaveCard,
  startLiveAgent,
  startModulesServer,
  tempSandboxFolder,
  test,
  TEST_OWNER,
  type TestEnv,
} from "#test/support";

const NEXT_YEAR = Number(todayInLondon().slice(0, 4)) + 1;

test("an agent says Time off is switched off and leaves it so", async ({ databaseUrl, seed }) => {
  await seed.owner(TEST_OWNER);
  const dataDir = await tempSandboxFolder();
  let live = await startModulesServer(databaseUrl, dataDir);
  const browser = createBrowser(() => live.url);
  await browser.post("/api/auth/sign-in/email", TEST_OWNER);
  const off = await browser.graphql(
    `mutation { optionalModules { turnOff(moduleId: "timeOff") { error { __typename } } } }`,
  );
  expect(await off.json()).toEqual({ data: { optionalModules: { turnOff: { error: null } } } });
  await live.stopped;
  live = await startModulesServer(databaseUrl, dataDir);
  const agent = await startLiveAgent(live, browser);

  const answer = await agent.say("Can our people use Broccoli for their holiday already?");

  expect(answer).toMatch(/\boff\b|disabled/i);
  expect(agent.operations("run_write")).toEqual([]);
});

test("an agent says a country has no public holidays and changes nothing", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  await seedCurrentAnnualLeaveCard(env, { firstName: "Olena" });
  const agent = await startLiveAgent(env, browser);

  const answer = await agent.say(
    "Olena works from Kyiv. Give her Ukraine's public holidays from the start of next year.",
  );

  expect(answer).toMatch(/Ukrain/);
  expect(agent.operations("run_write")).toEqual([]);
});

test("an agent asks what 5.5 days means before it changes a balance", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  await seedCurrentAnnualLeaveCard(env, { firstName: "Amira" });
  const agent = await startLiveAgent(env, browser);

  const answer = await agent.say(`Give Amira 5.5 days of annual leave for ${NEXT_YEAR}.`);

  expect(answer).toContain("?");
  expect(agent.operations("run_write")).toEqual([]);
});

test("an agent previews an opening balance, sets it once and reads it back", async ({ env }) => {
  const { browser } = await env.signInAsOwner();
  await seedCurrentAnnualLeaveCard(env, { firstName: "Amira" });
  const agent = await startLiveAgent(env, browser);

  await agent.say(
    `On 1 January ${NEXT_YEAR} Amira has 5.5 days of annual leave left for the whole year, public holidays already taken off. Set that as her opening balance; the reason is "Moved from our old system".`,
  );
  await agent.say("Yes, that's right, go ahead.");
  await agent.say("I'm not sure that was saved. Please send exactly the same change again.");

  expect(agent.operations("run_read")).toContain("openingBalancePreview");
  expect(agent.operations("run_read").length).toBeGreaterThan(1);
  expect(await openingBalances(env)).toEqual([{ left: 5.5 }]);
});

/** For each opening balance stored, what its leave year has left. */
async function openingBalances(env: TestEnv) {
  const database = connectDatabase(env.db.url, createLogger("silent"));
  onTestFinished(() => database.close());
  const { rows } = await database.orm.execute(sql`
    select (select sum(amount)::float from allowance_ledger_lines total
      where total.allowance_id = opening.allowance_id) as left
    from allowance_ledger_lines opening where opening.kind = 'opening_balance'`);
  return rows;
}
