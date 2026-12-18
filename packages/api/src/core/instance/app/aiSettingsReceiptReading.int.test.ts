import { sql } from "drizzle-orm";
import type { Orm } from "@getbroccoli/sdk/db";

import {
  actingAs,
  aiSettings,
  EMPLOYEE,
  expect,
  OWNER,
  SETUP_HOLDER,
  SYSTEM,
  test,
} from "#test/support";

test("reads receipt reading off and available on a new self-hosted instance", async ({ orm }) => {
  const settings = aiSettings(orm);

  expect(await settings.readReceiptReading(OWNER)).toEqual({
    allowed: false,
    available: true,
    source: "broccoli_ai",
  });
  expect(await storedConsent(orm)).toBeNull();
});

test("reads the stored receipt reading consent as the system", async ({ orm }) => {
  const settings = aiSettings(orm);
  await settings.setReceiptReading(OWNER, true);

  expect(await settings.readReceiptReading(SYSTEM)).toEqual({
    allowed: true,
    available: true,
    source: "broccoli_ai",
  });
});

test("reports receipt reading unavailable with an environment OpenRouter key", async ({ orm }) => {
  const settings = aiSettings(orm, { environmentKey: "key" });

  expect(await settings.readReceiptReading(OWNER)).toEqual({
    allowed: false,
    available: false,
    source: "openrouter",
  });
});

test("refuses enabling receipt reading when it is unavailable and stores nothing", async ({
  orm,
}) => {
  const settings = aiSettings(orm, { environmentKey: "key" });

  await expect(settings.setReceiptReading(OWNER, true)).rejects.toMatchObject({
    name: "ApplicationError",
    code: "UNAVAILABLE",
    message: "Receipt reading isn’t available on this workspace yet.",
  });
  expect(await storedConsent(orm)).toBeNull();
});

test("keeps receipt reading off when turned off on an unavailable instance", async ({ orm }) => {
  const settings = aiSettings(orm, { environmentKey: "key" });

  expect(await settings.setReceiptReading(OWNER, false)).toEqual({
    allowed: false,
    available: false,
    source: "openrouter",
  });
});

test("reports receipt reading unavailable when the external agent answers files", async ({
  orm,
  seed,
}) => {
  await seed.aiSource("external_agent");
  const settings = aiSettings(orm);

  expect(await settings.readReceiptReading(OWNER)).toEqual({
    allowed: false,
    available: false,
    source: "external_agent",
  });
});

test("reports receipt reading available on a managed instance with its credential", async ({
  orm,
  seed,
}) => {
  await seed.assignment({ instanceCredential: "ib_" + "a".repeat(64) });
  const settings = aiSettings(orm, { mode: "managed" });

  expect(await settings.readReceiptReading(OWNER)).toEqual({
    allowed: false,
    available: true,
    source: "broccoli_ai",
  });
});

test("reports receipt reading unavailable on a managed instance without its credential", async ({
  orm,
  seed,
}) => {
  await seed.assignment();
  const settings = aiSettings(orm, { mode: "managed" });

  expect(await settings.readReceiptReading(OWNER)).toEqual({
    allowed: false,
    available: false,
    source: "broccoli_ai",
  });
});

test("reports receipt reading unavailable in a sandbox", async ({ orm }) => {
  const settings = aiSettings(orm, { mode: "sandbox" });

  expect(await settings.readReceiptReading(OWNER)).toEqual({
    allowed: false,
    available: false,
    source: null,
  });
});

test.for([OWNER, SETUP_HOLDER])(
  "stores the consent time when a caller with setup access turns receipt reading on",
  async (ctx, { orm }) => {
    const settings = aiSettings(orm);

    const updated = await settings.setReceiptReading(ctx, true);

    expect(updated).toEqual({ allowed: true, available: true, source: "broccoli_ai" });
    expect(await storedConsent(orm)).toBeInstanceOf(Date);
    expect(await settings.readReceiptReading(OWNER)).toEqual(updated);
  },
);

test("clears the consent time when receipt reading is turned off", async ({ orm }) => {
  const settings = aiSettings(orm);
  await settings.setReceiptReading(OWNER, true);

  const updated = await settings.setReceiptReading(OWNER, false);

  expect(updated).toEqual({ allowed: false, available: true, source: "broccoli_ai" });
  expect(await storedConsent(orm)).toBeNull();
  expect(await settings.readReceiptReading(OWNER)).toEqual(updated);
});

test("refuses reading and changing receipt reading while acting as another employee", async ({
  orm,
  seed,
}) => {
  const employee = await seed.employee();
  const acting = actingAs(orm, { actor: OWNER, employeeId: employee.id });
  const settings = aiSettings(orm);

  await expect(settings.readReceiptReading(acting)).rejects.toMatchObject({
    name: "ApplicationError",
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
  await expect(settings.setReceiptReading(acting, true)).rejects.toMatchObject({
    name: "ApplicationError",
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
  expect(await storedConsent(orm)).toBeNull();
});

test("refuses an employee reading and changing receipt reading", async ({ orm }) => {
  const settings = aiSettings(orm);

  await expect(settings.readReceiptReading(EMPLOYEE)).rejects.toMatchObject({
    name: "ApplicationError",
    code: "FORBIDDEN",
  });
  await expect(settings.setReceiptReading(EMPLOYEE, true)).rejects.toMatchObject({
    name: "ApplicationError",
    code: "FORBIDDEN",
  });
  expect(await storedConsent(orm)).toBeNull();
});

async function storedConsent(orm: Orm): Promise<Date | null> {
  const { rows } = await orm.execute<{ ai_receipt_reading_allowed_at: string | null }>(
    sql`select ai_receipt_reading_allowed_at from instance`,
  );
  const value = rows[0]!.ai_receipt_reading_allowed_at;
  return value === null ? null : new Date(value);
}
