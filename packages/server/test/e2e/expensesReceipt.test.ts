import { addDays, todayInLondon } from "@getbroccoli/sdk/dates";
import type { ReceiptReading } from "@getbroccoli/sdk/files";
import pg from "pg";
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

test("a euro receipt is read into five lines converted at the stored rate", async () => {
  const { env, service, amira } = await startWithReceiptReading(true);
  await storeRate(env);
  service.answer(hotelReading("2026-12-08"));

  const expenseId = await submitReceipt(amira);

  await expectRead(amira, expenseId, "Hotel Exemple");
  expect(await receiptOf(amira, expenseId)).toEqual({
    spendDate: "2026-12-08",
    total: { minor: "37419", currency: "GBP" },
    receiptTotal: { minor: "43390", currency: "EUR" },
    foreign: { rateDate: "2026-12-08" },
    lines: [
      { description: "Room", amount: { minor: "16299" } },
      { description: "Room", amount: { minor: "16299" } },
      { description: "Breakfast", amount: { minor: "3105" } },
      { description: "Minibar", amount: { minor: "819" } },
      { description: "City tax", amount: { minor: "897" } },
    ],
  });
});

test("a euro receipt dated after today is edited without a rate, corrected and claimed", async () => {
  const { service, amira } = await startWithReceiptReading(true);
  const afterToday = addDays(todayInLondon(), 7);
  service.answer(hotelReading(afterToday));

  const id = await submitReceipt(amira);
  await expectRead(amira, id, "Hotel Exemple");
  expect(await receiptOf(amira, id)).toEqual({
    spendDate: afterToday,
    total: null,
    receiptTotal: { minor: "43390", currency: "EUR" },
    foreign: null,
    lines: [],
  });

  const read = await waitingOf(amira, id);
  const lines = read!.lines.map(({ category, description, original }) => ({
    categoryId: category.id,
    description,
    original: (Number(original.minor) / 100).toFixed(2),
    vatRate: "NO_VAT",
  }));
  lines[3] = { ...lines[3]!, description: "Minibar and water", original: "12.00" };
  const stay = { id, merchant: "Hotel Exemple", description: "FOLIO-1001", lines };
  await updateExpense(amira, {
    ...stay,
    spendDate: afterToday,
    foreign: { currency: "EUR", source: "ECB_DAILY" },
  });
  expect(await waitingOf(amira, id)).toMatchObject({
    currency: "EUR",
    total: { minor: "43640", currency: "EUR" },
    lines: [
      { position: 1, description: "Room", original: { minor: "18900" } },
      { position: 2, description: "Room", original: { minor: "18900" } },
      { position: 3, description: "Breakfast", original: { minor: "3600" } },
      { position: 4, description: "Minibar and water", original: { minor: "1200" } },
      { position: 5, description: "City tax", original: { minor: "1040" } },
    ],
  });
  expect(await claimOf(amira, id)).toEqual({
    claim: null,
    error: { __typename: "InvalidInputError" },
  });

  await updateExpense(amira, {
    ...stay,
    spendDate: addDays(todayInLondon(), -7),
    foreign: { currency: "EUR", source: "ENTERED_RATE", rate: "0.9" },
  });
  expect(await receiptOf(amira, id)).toMatchObject({
    total: { minor: "39276", currency: "GBP" },
    lines: [
      { description: "Room", amount: { minor: "17010" } },
      { description: "Room", amount: { minor: "17010" } },
      { description: "Breakfast", amount: { minor: "3240" } },
      { description: "Minibar and water", amount: { minor: "1080" } },
      { description: "City tax", amount: { minor: "936" } },
    ],
  });
  expect(await waitingOf(amira, id)).toBeNull();
  expect(await claimOf(amira, id)).toEqual({
    claim: { id: expect.any(String) as unknown, total: { minor: "39276", currency: "GBP" } },
    error: null,
  });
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
  return { env, service, owner, amira };
}

async function expectRead(
  browser: Browser,
  expenseId: string,
  merchant = "Pret A Manger",
): Promise<void> {
  await expect.poll(() => merchantOf(browser, expenseId), { timeout: 15_000 }).toBe(merchant);
}

function hotelReading(date: string): ReceiptReading {
  return {
    merchant: { value: "Hotel Exemple", confidence: 0.99 },
    date: { value: date, confidence: 0.99 },
    total: { value: "433.90", confidence: 0.99 },
    currency: { value: "EUR", confidence: 0.99 },
    net: { unread: "missing" },
    vatAmount: { unread: "missing" },
    vatRate: { unread: "missing" },
    tip: { unread: "missing" },
    discount: { unread: "missing" },
    receiptNumber: { value: "FOLIO-1001", confidence: 0.99 },
    country: { value: "FR", confidence: 0.99 },
    categoryName: { unread: "missing" },
    items: {
      confidence: 0.99,
      value: [
        { description: "Room", amount: "189.00" },
        { description: "Room", amount: "189.00" },
        { description: "Breakfast", amount: "36.00" },
        { description: "Minibar", amount: "9.50" },
        { description: "City tax", amount: "10.40" },
      ],
    },
  };
}

async function storeRate(env: TestEnv): Promise<void> {
  const client = new pg.Client({ connectionString: env.db.url });
  await client.connect();
  await client.query(
    "insert into exchange_rates (currency, date, per_eur) values ('GBP', '2026-12-08', 0.8624000000)",
  );
  await client.end();
}

async function receiptOf(browser: Browser, expenseId: string): Promise<unknown> {
  const response = await browser.graphql(
    `query($id: ID!) { expense(id: $id) { spendDate total { minor currency } receiptTotal { minor currency } foreign { rateDate } lines { description amount { minor } } } }`,
    { id: expenseId },
  );
  return ((await response.json()) as { data: { expense: unknown } }).data.expense;
}

/** What a receipt that waits for a rate holds in its own currency; null once it has pounds. */
async function waitingOf(browser: Browser, expenseId: string): Promise<WaitingReceipt | null> {
  const response = await browser.graphql(
    `query($id: ID!) { expense(id: $id) { unconverted { currency total { minor currency } lines { id position category { id } description original { minor currency } vatRate } } } }`,
    { id: expenseId },
  );
  const body = (await response.json()) as {
    data: { expense: { unconverted: WaitingReceipt | null } };
    errors?: unknown;
  };
  expect(body.errors).toBeUndefined();
  return body.data.expense.unconverted;
}

async function updateExpense(browser: Browser, input: Record<string, unknown>): Promise<void> {
  const response = await browser.graphql(
    `mutation Update($input: ExpenseUpdateInput!) { expenses { update(input: $input) { error { __typename } } } }`,
    { input },
  );
  expect(await response.json()).toEqual({ data: { expenses: { update: { error: null } } } });
}

async function claimOf(browser: Browser, expenseId: string): Promise<unknown> {
  const response = await browser.graphql(
    `mutation Claim($input: ExpenseClaimInput!) { expenses { claim(input: $input) { claim { id total { minor currency } } error { __typename } } } }`,
    { input: { expenseIds: [expenseId], title: null } },
  );
  return ((await response.json()) as { data: { expenses: { claim: unknown } } }).data.expenses
    .claim;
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

interface WaitingReceipt {
  lines: { category: { id: string }; description: string; original: { minor: string } }[];
}
type CreatedExpense = { data: { expenses: { create: { expense: { id: string } } } } };
type Claimed = { data: { expenses: { claim: { claim: { id: string } } } } };
type PreparedReceipt = { data: { expenses: { prepareReceipt: { expense: { id: string } } } } };
