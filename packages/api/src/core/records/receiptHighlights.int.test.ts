import type { ReceiptReading } from "@getbroccoli/sdk/files";

import {
  addReceiptAttachment,
  DEFAULT_RECEIPT_READING,
  expect,
  OWNER,
  receiptReadService,
  startFakeReceiptService,
  test,
} from "#test/support";

test("keeps valid highlights returned by the receipt client", async ({ orm, transact }) => {
  const fake = await startFakeReceiptService();
  const reading: ReceiptReading = {
    ...DEFAULT_RECEIPT_READING,
    highlights: [
      { field: "merchant", page: 0, box: [0, 0, 1, 0.1] },
      { field: "date", page: 0, box: [0.1, 0.2, 0.3, 0.1] },
      { field: "total", page: 1, box: [0.5, 0.8, 0.2, 0.1] },
      { field: "vat", page: 1, box: [0.5, 0.7, 0.2, 0.1] },
      { field: "currency", page: 1, box: [0.8, 0.8, 0.1, 0.1] },
    ],
  };
  fake.answer(reading);
  const { service, settings, observed } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);

  await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: [] });

  expect(observed.events).toEqual([
    { type: "files.receipt_read", payload: { attachmentId, status: "read", reading } },
  ]);
});

test.for([
  { reason: "an unknown field", field: "tip", page: 0, box: [0.1, 0.2, 0.3, 0.1] },
  { reason: "a negative page", field: "total", page: -1, box: [0.1, 0.2, 0.3, 0.1] },
  { reason: "a box value below zero", field: "total", page: 0, box: [-0.1, 0.2, 0.3, 0.1] },
  { reason: "a box value above one", field: "total", page: 0, box: [0.1, 0.2, 1.1, 0.1] },
])(
  "drops a highlight with $reason while keeping valid highlights",
  async ({ field, page, box }, { orm, transact }) => {
    const fake = await startFakeReceiptService();
    const reading: ReceiptReading = {
      ...DEFAULT_RECEIPT_READING,
      highlights: [{ field: "merchant", page: 0, box: [0.1, 0.2, 0.3, 0.1] }],
    };
    fake.answerRaw(
      JSON.stringify({ ...reading, highlights: [...reading.highlights!, { field, page, box }] }),
    );
    const { service, settings, observed } = receiptReadService(orm, fake.url);
    const attachmentId = await addReceiptAttachment(orm, transact);
    await settings.setReceiptReading(OWNER, true);

    await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: [] });

    expect(observed.events).toEqual([
      { type: "files.receipt_read", payload: { attachmentId, status: "read", reading } },
    ]);
  },
);

test("hands on where the receipt's items are printed beside its fields", async ({
  orm,
  transact,
}) => {
  const fake = await startFakeReceiptService();
  const total = { field: "total", page: 0, box: [0.5, 0.8, 0.2, 0.1] };
  const [first, second] = [
    { page: 0, box: [0.1, 0.3, 0.8, 0.03] },
    { page: 1, box: [0.1, 0.4, 0.8, 0.03] },
  ];
  fake.answerRaw(
    JSON.stringify({
      ...DEFAULT_RECEIPT_READING,
      highlights: [
        { field: "item", item: 0, ...first },
        total,
        { field: "item", item: -1, ...first },
        { field: "item", ...first },
        { field: "item", item: 1, ...second },
      ],
    }),
  );
  const { service, settings, observed } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);

  await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: [] });

  expect(observed.events).toMatchObject([
    {
      payload: {
        reading: {
          highlights: [total],
          itemHighlights: [
            { item: 0, ...first },
            { item: 1, ...second },
          ],
        },
      },
    },
  ]);
});

test("accepts a receipt reading without highlights", async ({ orm, transact }) => {
  const fake = await startFakeReceiptService();
  fake.answer(DEFAULT_RECEIPT_READING);
  const { service, settings, observed } = receiptReadService(orm, fake.url);
  const attachmentId = await addReceiptAttachment(orm, transact);
  await settings.setReceiptReading(OWNER, true);

  await service.jobs["files.readReceipt"]!.run({ attachmentId, categoryNames: [] });

  expect(observed.events).toMatchObject([
    {
      type: "files.receipt_read",
      payload: { attachmentId, status: "read", reading: DEFAULT_RECEIPT_READING },
    },
  ]);
});
