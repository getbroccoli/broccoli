import { expect, signInEmployee, test } from "#test/support";

const PREPARE_RECEIPT = `mutation PrepareReceipt { expenses { prepareReceipt { expense { id merchant spendDate total { minor currency } readingReceipt filledFromReceipt } error { __typename } } } }`;

const CLAIM = `mutation Claim($input: ExpenseClaimInput!) { expenses { claim(input: $input) { claim { id } error { __typename } } } }`;

test("an employee prepares an empty receipt, attaches a scan and cannot claim it unfilled", async ({
  env,
}) => {
  await env.seed.owner();
  const amira = await signInEmployee(env, "Amira");
  expect(await (await amira.browser.graphql("{ expenseReceiptReading }")).json()).toEqual({
    data: { expenseReceiptReading: false },
  });
  const prepared = (await (await amira.browser.graphql(PREPARE_RECEIPT)).json()) as PreparedReceipt;
  const { expense } = prepared.data.expenses.prepareReceipt;
  expect(prepared).toMatchObject({ data: { expenses: { prepareReceipt: { error: null } } } });
  expect(expense).toMatchObject({
    merchant: null,
    spendDate: null,
    total: null,
    readingReceipt: false,
    filledFromReceipt: [],
  });
  const attachmentQuery = new URLSearchParams({
    recordType: "expenses.Expense",
    recordId: expense.id,
    name: "pret.jpg",
  }).toString();
  const upload = await amira.browser.post(
    `/api/record-attachments?${attachmentQuery}`,
    Buffer.from("ffd8ff", "hex"),
  );
  expect(upload.status).toBe(201);
  const { attachment } = (await upload.json()) as { attachment: { id: string } };
  const synced = await amira.browser.graphql(
    `mutation SyncReceipt { expenses { syncReceipt(input: { expenseId: "${expense.id}", attachmentId: "${attachment.id}", removed: false }) { expense { id readingReceipt } error { __typename } } } }`,
  );
  expect(await synced.json()).toEqual({
    data: {
      expenses: {
        syncReceipt: { expense: { id: expense.id, readingReceipt: false }, error: null },
      },
    },
  });
  const claimed = await amira.browser.graphql(CLAIM, {
    input: { expenseIds: [expense.id], title: null },
  });
  expect(await claimed.json()).toMatchObject({
    data: { expenses: { claim: { claim: null, error: { __typename: "InvalidInputError" } } } },
  });
});

type PreparedReceipt = { data: { expenses: { prepareReceipt: { expense: { id: string } } } } };
