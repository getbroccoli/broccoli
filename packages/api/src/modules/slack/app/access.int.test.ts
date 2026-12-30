import type { Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { expect, EMPLOYEE, slackServices, test } from "#test/support";

type SlackUseCases = ReturnType<typeof slackServices>;

const calls = {
  beginSlackConnection: (slack, ctx) =>
    slack.beginSlackConnection(ctx, "https://example.com/callback"),
  connectWithBotToken: (slack, ctx) => slack.connectWithBotToken(ctx, "xoxb-1-test"),
  disconnectSlack: (slack, ctx, transact) => transact((tx) => slack.disconnectSlack(ctx, tx)),
  getSlackConnection: (slack, ctx) => slack.getSlackConnection(ctx),
  readSlackMembers: (slack, ctx) => slack.readSlackMembers(ctx, { knownPhotos: new Map() }),
} satisfies Record<
  Exclude<keyof SlackUseCases, "finishSlackConnection">,
  (slack: SlackUseCases, ctx: SecurityContext, transact: Transact) => unknown
>;

test.for(Object.entries(calls))("%s refuses an employee", async ([, call], { orm, transact }) => {
  const slack = slackServices(orm);

  await expect(async () => {
    await call(slack, EMPLOYEE, transact);
  }).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Only admins can do this.",
    fieldErrors: [],
  });
});
