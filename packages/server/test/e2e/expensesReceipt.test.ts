import { onTestFinished } from "vitest";

import {
  approveReviewedImport,
  type Browser,
  expect,
  signInEmployee,
  startFakeReceiptService,
  test,
  TEST_OWNER,
  TestEnv,
} from "#test/support";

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
  const attachmentId = await attachReceipt(amira.browser, expense.id, "pret.jpg");
  const synced = await amira.browser.graphql(
    `mutation SyncReceipt { expenses { syncReceipt(input: { expenseId: "${expense.id}", attachmentId: "${attachmentId}", removed: false }) { expense { id readingReceipt } error { __typename } } } }`,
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

test("an employee can't delete the receipt of a claimed expense until the claim is withdrawn", async ({
  env,
}) => {
  await env.seed.owner();
  const amira = await signInEmployee(env, "Amira");
  const { data } = (await (await amira.browser.graphql("{ expenseCategories { id } }")).json()) as {
    data: { expenseCategories: { id: string }[] };
  };
  const created = await amira.browser.graphql(
    `mutation Create($input: ExpenseCreateInput!) { expenses { create(input: $input) { expense { id } } } }`,
    {
      input: {
        spendDate: "2026-12-08",
        merchant: "Pret",
        description: null,
        lines: [
          {
            categoryId: data.expenseCategories[0]!.id,
            description: null,
            amount: "9.60",
            vatRate: "STANDARD_20",
          },
        ],
      },
    },
  );
  const expenseId = ((await created.json()) as CreatedExpense).data.expenses.create.expense.id;
  const receiptId = await attachReceipt(amira.browser, expenseId, "pret.jpg");
  const claimed = await amira.browser.graphql(CLAIM, {
    input: { expenseIds: [expenseId], title: null },
  });
  const claimId = ((await claimed.json()) as Claimed).data.expenses.claim.claim.id;

  expect(await deleteReceipt(amira.browser, receiptId)).toEqual({
    __typename: "ConflictError",
    message: "Files can’t be deleted while the expense is in a claim. You can still add files.",
  });
  await attachReceipt(amira.browser, expenseId, "late.jpg");

  await amira.browser.graphql(
    `mutation Withdraw($id: ID!) { expenses { withdrawClaim(input: { claimId: $id }) { claim { id } } } }`,
    { id: claimId },
  );
  expect(await deleteReceipt(amira.browser, receiptId)).toBeNull();
});

test("a new receipt is read once the owner confirmed it at setup", async () => {
  const { service, amira } = await startWithReceiptReading(true);

  const expenseId = await submitReceipt(amira);

  await expectRead(amira, expenseId);
  expect(service.receiptRequests()).toHaveLength(1);
});

test("turning receipt reading on never reads the receipts attached before", async () => {
  const { service, owner, amira } = await startWithReceiptReading(false);
  const attachedBefore = await submitReceipt(amira);

  await answerReceiptReading(owner, true);
  const attachedAfter = await submitReceipt(amira);

  await expectRead(amira, attachedAfter);
  expect(await merchantOf(amira, attachedBefore)).toBeNull();
  expect(service.receiptRequests()).toHaveLength(1);
});

/** Sets up a workspace whose owner answered for receipts at setup, with a fake receipt service. */
async function startWithReceiptReading(allowed: boolean) {
  const service = await startFakeReceiptService();
  const env = await TestEnv.start({ broccoliAiUrl: service.url });
  onTestFinished(() => env.stop());
  const owner = await env.startSetupAtImport();
  await answerReceiptReading(owner, allowed);
  await approveReviewedImport(owner);
  const created = await owner.post("/api/auth/setup", TEST_OWNER);
  expect(created.status).toBe(200);
  const amira = (await signInEmployee(env, "Amira")).browser;
  return { service, owner, amira };
}

async function expectRead(browser: Browser, expenseId: string): Promise<void> {
  await expect
    .poll(() => merchantOf(browser, expenseId), { timeout: 15_000 })
    .toBe("Pret A Manger");
}

async function answerReceiptReading(browser: Browser, allowed: boolean): Promise<void> {
  const response = await browser.graphql(
    "mutation($allowed: Boolean!) { system { setReceiptReading(input: { allowed: $allowed }) { ai { receiptReading { allowed } } } } }",
    { allowed },
  );
  expect(await response.json()).toEqual({
    data: { system: { setReceiptReading: { ai: { receiptReading: { allowed } } } } },
  });
}

/** Prepares an expense with a receipt, as the web app does; returns the expense's id. */
async function submitReceipt(browser: Browser): Promise<string> {
  const prepared = (await (await browser.graphql(PREPARE_RECEIPT)).json()) as PreparedReceipt;
  const expenseId = prepared.data.expenses.prepareReceipt.expense.id;
  const attachmentId = await attachReceipt(browser, expenseId, "pret.jpg");
  const synced = await browser.graphql(
    `mutation Sync($input: SyncReceiptInput!) { expenses { syncReceipt(input: $input) { error { __typename } } } }`,
    { input: { expenseId, attachmentId, removed: false } },
  );
  expect(await synced.json()).toEqual({ data: { expenses: { syncReceipt: { error: null } } } });
  return expenseId;
}

async function merchantOf(browser: Browser, expenseId: string): Promise<string | null> {
  const response = await browser.graphql(`query($id: ID!) { expense(id: $id) { merchant } }`, {
    id: expenseId,
  });
  return ((await response.json()) as { data: { expense: { merchant: string | null } } }).data
    .expense.merchant;
}

async function attachReceipt(browser: Browser, recordId: string, name: string): Promise<string> {
  const query = new URLSearchParams({ recordType: "expenses.Expense", recordId, name }).toString();
  const upload = await browser.post(
    `/api/record-attachments?${query}`,
    Buffer.from("ffd8ff", "hex"),
  );
  expect(upload.status).toBe(201);
  return ((await upload.json()) as { attachment: { id: string } }).attachment.id;
}

/** The refusal of a delete, or null once the file is gone. */
async function deleteReceipt(browser: Browser, id: string): Promise<unknown> {
  const deleted = await browser.graphql(
    `mutation Delete($id: ID!) { records { deleteAttachment(input: { id: $id }) { error { __typename ... on ConflictError { message } } } } }`,
    { id },
  );
  const body = (await deleted.json()) as {
    data: { records: { deleteAttachment: { error: unknown } } };
  };
  return body.data.records.deleteAttachment.error;
}

type CreatedExpense = { data: { expenses: { create: { expense: { id: string } } } } };
type Claimed = { data: { expenses: { claim: { claim: { id: string } } } } };
type PreparedReceipt = { data: { expenses: { prepareReceipt: { expense: { id: string } } } } };
