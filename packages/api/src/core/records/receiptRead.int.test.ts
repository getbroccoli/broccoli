import {
  addReceiptAttachment,
  EMPLOYEE,
  expect,
  OWNER,
  receiptReadService,
  startFakeReceiptService,
  test,
} from "#test/support";

test("queues a receipt read in the caller's transaction when allowed", async ({
  orm,
  transact,
}) => {
  const fake = await startFakeReceiptService();
  const { service, settings, queue } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);

  const queued = await transact((tx) =>
    service.readReceipt(tx, { attachmentId, categoryNames: ["Meals"] }),
  );

  expect(queued).toBe(true);
  expect(queue.sent).toEqual([
    { name: "files.readReceipt", payload: { attachmentId, categoryNames: ["Meals"] } },
  ]);
});

test("queues a receipt read with no categories when they are omitted", async ({
  orm,
  transact,
}) => {
  const fake = await startFakeReceiptService();
  const { service, settings, queue } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);

  const queued = await transact((tx) => service.readReceipt(tx, { attachmentId }));

  expect(queued).toBe(true);
  expect(queue.sent).toEqual([
    { name: "files.readReceipt", payload: { attachmentId, categoryNames: [] } },
  ]);
});

test("queues nothing before consent is given", async ({ orm, transact }) => {
  const fake = await startFakeReceiptService();
  const { service, queue } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);

  const queued = await transact((tx) => service.readReceipt(tx, { attachmentId }));

  expect(queued).toBe(false);
  expect(queue.sent).toEqual([]);
});

test("queues nothing when the AI source cannot read receipts", async ({ orm, seed, transact }) => {
  const fake = await startFakeReceiptService();
  const { service, settings, queue } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);
  await seed.aiSource("openrouter", "key");

  const queued = await transact((tx) => service.readReceipt(tx, { attachmentId }));

  expect(queued).toBe(false);
  expect(queue.sent).toEqual([]);
});

test("refuses a receipt read for an attachment that does not exist", async ({ orm, transact }) => {
  const fake = await startFakeReceiptService();
  const { service, queue } = receiptReadService(orm, fake.url);

  await expect(
    transact((tx) =>
      service.readReceipt(tx, { attachmentId: "018dd238-f8b2-7000-8000-000000000099" }),
    ),
  ).rejects.toMatchObject({
    name: "ApplicationError",
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "attachmentId", code: "not_found" }],
  });
  expect(queue.sent).toEqual([]);
});

test("reports receipt reading available only after consent", async ({ orm }) => {
  const fake = await startFakeReceiptService();
  const { service, settings } = receiptReadService(orm, fake.url);

  expect(await service.receiptReadingAvailable(EMPLOYEE)).toBe(false);
  await settings.setReceiptReading(OWNER, true);
  expect(await service.receiptReadingAvailable(EMPLOYEE)).toBe(true);
});

test("reports receipt reading unavailable after consent is turned off", async ({ orm }) => {
  const fake = await startFakeReceiptService();
  const { service, settings } = receiptReadService(orm, fake.url);
  await settings.setReceiptReading(OWNER, true);
  await settings.setReceiptReading(OWNER, false);

  expect(await service.receiptReadingAvailable(OWNER)).toBe(false);
});

test("reports receipt reading unavailable when the AI source cannot read receipts", async ({
  orm,
  seed,
}) => {
  const fake = await startFakeReceiptService();
  const { service, settings } = receiptReadService(orm, fake.url);
  await settings.setReceiptReading(OWNER, true);
  await seed.aiSource("openrouter", "key");

  expect(await service.receiptReadingAvailable(OWNER)).toBe(false);
});
