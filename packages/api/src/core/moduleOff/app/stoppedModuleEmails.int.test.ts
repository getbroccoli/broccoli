import { sql, type Orm } from "@getbroccoli/sdk/db";

import {
  createLogger,
  expect,
  fakeMail,
  mailSettings,
  owners,
  SYSTEM,
  test,
  TEST_OWNER,
} from "#test/support";

import { stoppedModuleEmailsJob } from "./stoppedModuleEmails";

test("emails the owner once when a module stops working", async ({ orm, seed }) => {
  await seed.owner(TEST_OWNER);
  await seed.mailSettings({ linkOrigin: "https://saved.example.com" });
  await seedStoppedModule(orm);
  const { job, mail } = stoppedModuleEmailJob(orm);

  await job.run({});

  expect(mail.messages).toMatchObject([
    {
      template: { name: "module_stopped_working" },
      to: TEST_OWNER.email,
      fromName: "Broccoli",
      values: {
        moduleName: "Leave reports",
        reason: "sdk_range_unmet",
        modulesLink: "https://saved.example.com/settings/modules",
        recipient: TEST_OWNER.email,
      },
    },
  ]);
  await job.run({});

  expect(mail.messages).toHaveLength(1);
  const { rows } = await orm.execute(
    sql`select notified_at is not null as notified from module_off`,
  );
  expect(rows).toEqual([{ notified: true }]);
});

test("sends no email for a module an admin turned off", async ({ orm, seed }) => {
  await seed.owner(TEST_OWNER);
  await seed.mailSettings();
  await orm.execute(sql`
    insert into module_off (module_id, cause)
    values ('acme.leaveReports', 'turned_off_by_admin')
  `);
  const { job, mail } = stoppedModuleEmailJob(orm);

  await job.run({});

  expect(mail.messages).toEqual([]);
});

test("emails the owner on the next run after email is set up", async ({ orm, seed }) => {
  await seed.owner(TEST_OWNER);
  await seedStoppedModule(orm);
  const { job, mail } = stoppedModuleEmailJob(orm);

  await job.run({});

  expect(mail.messages).toEqual([]);
  expect((await orm.execute(sql`select notified_at from module_off`)).rows).toEqual([
    { notified_at: null },
  ]);

  await seed.mailSettings();
  await job.run({});

  expect(mail.messages).toHaveLength(1);
});

async function seedStoppedModule(orm: Orm) {
  // PostgreSQL can store more precision than the Date read back by the job.
  await orm.execute(sql`
    insert into module_off (module_id, cause, reason, digest, release, detail, off_at)
    values ('acme.leaveReports', 'stopped_working', 'sdk_range_unmet',
      ${"sha256:" + "a".repeat(64)}, '1.0', 'SDK_RANGE_UNMET',
      '2026-12-14T12:00:00.123456Z'::timestamptz)
  `);
}

function stoppedModuleEmailJob(orm: Orm) {
  const mail = fakeMail();
  const settings = mailSettings(orm, { mail });
  const jobs = stoppedModuleEmailsJob({
    orm,
    logger: createLogger("silent"),
    readOwnerEmail: async () => (await owners.readOwner(orm))?.email ?? null,
    readMailer: () => settings.readMailer(SYSTEM),
  });
  return { job: jobs["moduleOff.emailStoppedModules"]!, mail };
}
