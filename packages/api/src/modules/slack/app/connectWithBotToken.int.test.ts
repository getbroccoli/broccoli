import { vi } from "vitest";

import { actingAs, expect, OWNER, slackServices, test, TEST_SECRET_BOX } from "#test/support";

import { SlackRefusedError, type SlackApi } from "../../../integrations/slack";
import { slackConnectionRepository } from "../db";

test("connects the workspace of the pasted token in place of an earlier one", async ({
  orm,
  seed,
}) => {
  await seed.slackConnection({ teamId: "T0", teamName: "Earlier Workspace" });
  const readGrant = vi.fn<SlackApi["readGrant"]>().mockResolvedValue(GRANT);
  const slack = slackServices(orm, { slackApi: { readGrant } });

  expect(await slack.connectWithBotToken(OWNER, `  ${BOT_TOKEN}\n`)).toEqual({
    teamId: "T1",
    teamName: "Acme Workspace",
  });

  expect(readGrant).toHaveBeenCalledExactlyOnceWith(BOT_TOKEN);
  const stored = await slackConnectionRepository(orm).read();
  expect(stored).toMatchObject({ teamId: "T1", teamName: "Acme Workspace" });
  expect(TEST_SECRET_BOX.decrypt(stored!.encryptedToken)).toBe(BOT_TOKEN);
});

test.for([
  {
    name: "a token Slack refuses",
    readGrant: () => Promise.reject(new SlackRefusedError("token_revoked")),
    refusal: { code: "INVALID_INPUT", fieldErrors: [{ field: "botToken", code: "invalid" }] },
  },
  {
    name: "a token that can't read emails",
    readGrant: () => Promise.resolve({ ...GRANT, scopes: ["users:read"] }),
    refusal: {
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "botToken", code: "missing_scopes" }],
    },
  },
  {
    name: "a token while Slack is too busy",
    readGrant: () => Promise.reject(new SlackRefusedError("ratelimited")),
    refusal: { code: "UNAVAILABLE" },
  },
])(
  "refuses $name and keeps the earlier connection",
  async ({ readGrant, refusal }, { orm, seed }) => {
    await seed.slackConnection({ teamId: "T0", teamName: "Earlier Workspace" });
    const slack = slackServices(orm, { slackApi: { readGrant } });

    await expect(slack.connectWithBotToken(OWNER, BOT_TOKEN)).rejects.toMatchObject(refusal);

    expect(await slack.getSlackConnection(OWNER)).toEqual({
      teamId: "T0",
      teamName: "Earlier Workspace",
    });
  },
);

test.for(["", "test-token", "xoxp-1-test", "xoxb-1 test"])(
  "refuses %j, which is no bot token, without asking Slack",
  async (pasted, { orm }) => {
    const readGrant = vi.fn<SlackApi["readGrant"]>();
    const slack = slackServices(orm, { slackApi: { readGrant } });

    await expect(slack.connectWithBotToken(OWNER, pasted)).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "botToken", code: "invalid" }],
    });

    expect(readGrant).not.toHaveBeenCalled();
  },
);

test("refuses a bot token on a managed instance", async ({ orm }) => {
  const slack = slackServices(orm, { mode: "managed" });

  await expect(slack.connectWithBotToken(OWNER, BOT_TOKEN)).rejects.toMatchObject({
    code: "CONFLICT",
  });
});

test("refuses a bot token while acting as another employee", async ({ orm, seed }) => {
  const employee = await seed.employee();
  const acting = actingAs(orm, { actor: OWNER, employeeId: employee.id });

  await expect(slackServices(orm).connectWithBotToken(acting, BOT_TOKEN)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});

const BOT_TOKEN = "xoxb-1-test";

const GRANT = {
  accessToken: BOT_TOKEN,
  scopes: ["users:read", "users:read.email"],
  team: { id: "T1", name: "Acme Workspace" },
};
