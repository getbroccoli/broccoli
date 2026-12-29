import { sql } from "drizzle-orm";

import {
  addReceiptAttachment,
  DEFAULT_RECEIPT_READING,
  expect,
  MANAGED_INSTANCE_CREDENTIAL,
  OWNER,
  PNG,
  receiptReadService,
  startFakeReceiptService,
  test,
} from "#test/support";

test("reads a receipt, sends it to the service and publishes its reading", async ({
  orm,
  transact,
}) => {
  const fake = await startFakeReceiptService();
  const { service, settings, observed } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);

  await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: ["Meals"] });

  const [token] = fake.issuedTokens();
  expect(token).toEqual(expect.any(String));
  expect(fake.tokenRequests()).toMatchObject([
    { path: "/v1/tokens", headers: { "x-broccoli-client": "broccoli/0.0.0" } },
  ]);
  expect(fake.receiptRequests()).toHaveLength(1);
  const request = fake.receiptRequests()[0]!;
  expect(request.path).toBe("/v1/receipts");
  expect(request.headers).toMatchObject({
    authorization: `Bearer ${token}`,
    "x-broccoli-client": "broccoli/0.0.0",
    "content-type": "image/png",
    "content-length": String(PNG.length),
    "x-broccoli-receipt-highlights": "1",
    "x-broccoli-receipt-categories": Buffer.from(JSON.stringify(["Meals"])).toString("base64url"),
  });
  expect(request.body).toEqual(PNG);
  expect(observed.events).toEqual([
    {
      type: "files.receipt_read",
      payload: { attachmentId, status: "read", reading: DEFAULT_RECEIPT_READING },
    },
  ]);
});

test("publishes unavailable and sends nothing when consent is turned off after queueing", async ({
  orm,
  transact,
}) => {
  const fake = await startFakeReceiptService();
  const { service, settings, observed } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);
  await settings.setReceiptReading(OWNER, false);

  await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: [] });

  expect(fake.httpRequests()).toEqual([]);
  expect(observed.events).toEqual([
    {
      type: "files.receipt_read",
      payload: { attachmentId, status: "failed", reason: "unavailable" },
    },
  ]);
});

test("publishes unavailable and sends nothing when the AI source cannot read receipts", async ({
  orm,
  seed,
  transact,
}) => {
  const fake = await startFakeReceiptService();
  const { service, settings, observed } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);
  await seed.aiSource("openrouter", "key");

  await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: [] });

  expect(fake.httpRequests()).toEqual([]);
  expect(observed.events).toEqual([
    {
      type: "files.receipt_read",
      payload: { attachmentId, status: "failed", reason: "unavailable" },
    },
  ]);
});

test("publishes unavailable and sends nothing when the attachment is gone", async ({
  orm,
  transact,
}) => {
  const fake = await startFakeReceiptService();
  const { service, settings, observed } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);
  await orm.execute(sql`delete from record_attachments where id = ${attachmentId}`);

  await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: [] });

  expect(fake.httpRequests()).toEqual([]);
  expect(observed.events).toEqual([
    {
      type: "files.receipt_read",
      payload: { attachmentId, status: "failed", reason: "unavailable" },
    },
  ]);
});

test.for([403, 415])(
  "publishes refused when the receipt service refuses with HTTP %s",
  async (status, { orm, transact }) => {
    const fake = await startFakeReceiptService();
    fake.fail(status);
    const { service, settings, observed } = receiptReadService(orm, fake.url);
    const attachmentId = await addReceiptAttachment(orm, transact);
    await settings.setReceiptReading(OWNER, true);

    await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: [] });

    expect(observed.events).toEqual([
      {
        type: "files.receipt_read",
        payload: { attachmentId, status: "failed", reason: "refused" },
      },
    ]);
  },
);

test("publishes refused without calling the service for an unsupported file type", async ({
  orm,
  transact,
}) => {
  const fake = await startFakeReceiptService();
  const { service, settings, observed } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact, {
    name: "receipt.txt",
    bytes: Buffer.from("plain text receipt\n"),
  });
  await settings.setReceiptReading(OWNER, true);

  await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: [] });

  expect(fake.httpRequests()).toEqual([]);
  expect(observed.events).toEqual([
    {
      type: "files.receipt_read",
      payload: { attachmentId, status: "failed", reason: "refused" },
    },
  ]);
});

test("publishes unreachable when the receipt service answers 500", async ({ orm, transact }) => {
  const fake = await startFakeReceiptService();
  fake.fail(500);
  const { service, settings, observed } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);

  await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: [] });

  expect(observed.events).toEqual([
    {
      type: "files.receipt_read",
      payload: { attachmentId, status: "failed", reason: "unreachable" },
    },
  ]);
});

test("publishes unreachable when the receipt service cannot be reached", async ({
  orm,
  transact,
}) => {
  const { service, settings, observed } = receiptReadService(orm, "http://127.0.0.1:9");
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);

  await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: [] });

  expect(observed.events).toEqual([
    {
      type: "files.receipt_read",
      payload: { attachmentId, status: "failed", reason: "unreachable" },
    },
  ]);
});

test("publishes unreachable when the receipt service answers a malformed body", async ({
  orm,
  transact,
}) => {
  const fake = await startFakeReceiptService();
  fake.answerRaw("not json");
  const { service, settings, observed } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);

  await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: [] });

  expect(observed.events).toEqual([
    {
      type: "files.receipt_read",
      payload: { attachmentId, status: "failed", reason: "unreachable" },
    },
  ]);
});

test("replaces the Broccoli AI token once when the receipt service refuses it", async ({
  orm,
  transact,
}) => {
  const fake = await startFakeReceiptService();
  const { service, settings, observed } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);
  await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: [] });
  expect(fake.receiptRequests()).toHaveLength(1);
  expect(observed.events).toHaveLength(1);
  observed.events.length = 0;
  fake.forgetTokens();

  await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: [] });

  const [firstToken, secondToken] = fake.issuedTokens();
  expect(fake.issuedTokens()).toHaveLength(2);
  expect(secondToken).not.toBe(firstToken);
  expect(
    fake
      .receiptRequests()
      .slice(1)
      .map(({ headers }) => headers.authorization),
  ).toEqual([`Bearer ${firstToken}`, `Bearer ${secondToken}`]);
  expect(observed.events).toEqual([
    {
      type: "files.receipt_read",
      payload: { attachmentId, status: "read", reading: DEFAULT_RECEIPT_READING },
    },
  ]);
});

test("uses the instance credential and no token on a managed instance", async ({
  orm,
  seed,
  transact,
}) => {
  const fake = await startFakeReceiptService();
  await seed.assignment({ instanceCredential: MANAGED_INSTANCE_CREDENTIAL });
  fake.acceptCredential(MANAGED_INSTANCE_CREDENTIAL);
  const { service, settings, observed } = receiptReadService(orm, fake.url, { mode: "managed" });
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);

  await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: ["Meals"] });

  expect(fake.tokenRequests()).toEqual([]);
  expect(fake.issuedTokens()).toEqual([]);
  expect(fake.receiptRequests()).toMatchObject([
    {
      path: "/v1/receipts",
      headers: { authorization: `Bearer ${MANAGED_INSTANCE_CREDENTIAL}` },
    },
  ]);
  expect(observed.events).toEqual([
    {
      type: "files.receipt_read",
      payload: { attachmentId, status: "read", reading: DEFAULT_RECEIPT_READING },
    },
  ]);
});

test("publishes unreachable when the token service answers an unreadable body", async ({
  orm,
  transact,
}) => {
  const fake = await startFakeReceiptService();
  fake.answerTokenRaw("not json");
  const { service, settings, observed } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);

  await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: [] });

  expect(observed.events).toEqual([
    {
      type: "files.receipt_read",
      payload: { attachmentId, status: "failed", reason: "unreachable" },
    },
  ]);
  expect(fake.receiptRequests()).toEqual([]);
});

test("accepts an empty receipt items list", async ({ orm, transact }) => {
  const fake = await startFakeReceiptService();
  const reading = { ...DEFAULT_RECEIPT_READING, items: { value: [], confidence: 0.9 } };
  fake.answer(reading);
  const { service, settings, observed } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);

  await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: [] });

  expect(observed.events).toEqual([
    {
      type: "files.receipt_read",
      payload: { attachmentId, status: "read", reading },
    },
  ]);
});

test("publishes unreachable once the read ran out of retries", async ({ orm, transact }) => {
  const fake = await startFakeReceiptService();
  const { service, observed } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);

  await service.jobs["files.readReceipt"]!.onFailed({ attachmentId, categoryNames: [] });

  expect(observed.events).toEqual([
    {
      type: "files.receipt_read",
      payload: { attachmentId, status: "failed", reason: "unreachable" },
    },
  ]);
});
