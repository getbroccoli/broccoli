import pg from "pg";

import { copyInvite, expect, signInEmployee, test, type Browser } from "#test/support";

const CREATE = `mutation Create($input: ExpenseCreateInput!) { expenses { create(input: $input) { expense { id total { minor } vat { minor } access { canUpdate canDelete } } error { __typename } } } }`;

const CLAIM = `mutation Claim($input: ExpenseClaimInput!) { expenses { claim(input: $input) { claim { id } error { __typename } } } }`;

const CREATE_MILEAGE = `mutation CreateMileage($input: MileageInput!) { expenses { createMileage(input: $input) { expense { id kind merchant total { minor } lines { miles ratePence amount { minor } taxable { minor } } } error { __typename } } } }`;

const MY_CLAIMS = `{ myExpenseClaims { edges { node { title status total { minor currency } expenses { merchant status } } } } }`;

const CREATE_FOREIGN = `mutation CreateForeign($input: ExpenseCreateInput!) { expenses { create(input: $input) { expense { id total { minor } vat { minor } foreign { rate source flag } lines { original { minor } } } error { __typename } } } }`;

test("an employee adds two receipts, claims them with a title, sees it submitted and withdraws it", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  await allowClaimsWithoutAReceipt(owner);
  const amira = await signInEmployee(env, "Amira");
  const currency = await amira.browser.graphql("{ expenseCurrency }");
  expect(await currency.json()).toEqual({ data: { expenseCurrency: "GBP" } });
  const meals = await categoryId(amira.browser, "Meals");
  const hotel = await recordExpense(amira.browser, "Premier Inn", [
    { categoryId: await categoryId(amira.browser, "Accommodation"), amount: "96.00" },
    { categoryId: meals, amount: "12.00", vatRate: "ZERO_RATED" },
  ]);
  expect(hotel).toMatchObject({
    total: { minor: "10800" },
    vat: { minor: "1600" },
    access: { canUpdate: true, canDelete: true },
  });
  const lunch = await recordExpense(amira.browser, "Pret", [{ categoryId: meals, amount: "9.60" }]);

  const claimed = await amira.browser.graphql(CLAIM, {
    input: { expenseIds: [hotel.id, lunch.id], title: "Leeds trip" },
  });
  const { claim } = ((await claimed.json()) as ClaimResponse).data.expenses.claim;
  const submitted = await amira.browser.graphql(MY_CLAIMS);
  expect(await submitted.json()).toEqual({
    data: {
      myExpenseClaims: {
        edges: [
          {
            node: {
              title: "Leeds trip",
              status: "SUBMITTED",
              total: { minor: "11760", currency: "GBP" },
              expenses: [
                { merchant: "Premier Inn", status: "SUBMITTED" },
                { merchant: "Pret", status: "SUBMITTED" },
              ],
            },
          },
        ],
      },
    },
  });

  const withdrawn = await amira.browser.graphql(
    `mutation Withdraw($id: ID!) { expenses {
      withdrawClaim(input: { claimId: $id }) { claim { status } error { __typename } }
    } }`,
    { id: claim.id },
  );
  expect(await withdrawn.json()).toEqual({
    data: { expenses: { withdrawClaim: { claim: { status: "WITHDRAWN" }, error: null } } },
  });
});

test("a waiting claim follows its claimant to their new manager", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();
  await allowClaimsWithoutAReceipt(owner);
  const amira = await signInEmployee(env, "Amira");
  const rachel = await signInEmployee(env, "Rachel");
  const tom = await signInEmployee(env, "Tom");
  await setManager(owner, amira.id, rachel.id);
  const meals = await categoryId(amira.browser, "Meals");
  const lunch = await recordExpense(amira.browser, "Pret", [{ categoryId: meals, amount: "9.60" }]);
  await amira.browser.graphql(CLAIM, { input: { expenseIds: [lunch.id], title: null } });
  expect(await claimHolders(amira.browser)).toEqual([rachel.id]);

  await setManager(owner, amira.id, tom.id);

  expect(await claimHolders(amira.browser)).toEqual([tom.id]);
});

test("an expense and a claim are found by an id in capitals", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();
  await allowClaimsWithoutAReceipt(owner);
  const amira = await signInEmployee(env, "Amira");
  const lines = [{ categoryId: await categoryId(amira.browser, "Meals"), amount: "9.60" }];
  const lunch = await recordExpense(amira.browser, "Pret", lines);
  const draft = await recordExpense(amira.browser, "Leon", lines);
  const claimed = await amira.browser.graphql(CLAIM, {
    input: { expenseIds: [lunch.id], title: null },
  });
  const { claim } = ((await claimed.json()) as ClaimResponse).data.expenses.claim;

  const found = await amira.browser.graphql(
    `query Find($expense: ID!, $claim: ID!) {
      expense(id: $expense) { id } expenseClaim(id: $claim) { id }
    }`,
    { expense: lunch.id.toUpperCase(), claim: claim.id.toUpperCase() },
  );
  expect(await found.json()).toEqual({
    data: { expense: { id: lunch.id }, expenseClaim: { id: claim.id } },
  });

  const deleted = await amira.browser.graphql(
    `mutation Delete($id: ID!) { expenses {
      delete(input: { id: $id }) { deletedId error { __typename } }
    } }`,
    { id: draft.id.toUpperCase() },
  );
  expect(await deleted.json()).toEqual({
    data: { expenses: { delete: { deletedId: draft.id, error: null } } },
  });
});

test("an employee marking a claim paid is told there is no such claim", async ({ env }) => {
  const amira = await signInEmployee(env, "Amira");
  const paid = await amira.browser.graphql(
    `mutation Pay($id: ID!) { expenses {
      markClaimsPaid(input: { claimIds: [$id], paidOn: "2026-12-16", method: BANK_TRANSFER }) {
        claims { id } error { __typename }
      }
    } }`,
    { id: "019b0000-0000-7000-8000-000000000001" },
  );
  expect(await paid.json()).toEqual({
    data: {
      expenses: { markClaimsPaid: { claims: null, error: { __typename: "NotFoundError" } } },
    },
  });
});

test("the owner acting as an invited Finance person sees everyone's claims and no private draft", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  await allowClaimsWithoutAReceipt(owner);
  const amira = await signInEmployee(env, "Amira");
  const rachel = await signInEmployee(env, "Rachel");
  await setManager(owner, amira.id, rachel.id);
  const lines = [{ categoryId: await categoryId(amira.browser, "Meals"), amount: "9.60" }];
  const submitClaim = async (title: string) => {
    const { id } = await recordExpense(amira.browser, title, lines);
    await amira.browser.graphql(CLAIM, { input: { expenseIds: [id], title } });
  };
  await submitClaim("Leeds trip");
  await approveWaitingTasks(rachel.browser);
  await submitClaim("York trip");
  await submitClaim("Bath trip");
  const draft = await recordExpense(amira.browser, "Private draft", lines);
  const finance = await env.seed.employee();
  await copyInvite(owner, finance.id, ["expenses.FINANCE"]);

  expect((await owner.post("/api/auth/act-as", { employeeId: finance.id })).status).toBe(200);

  const seen = await owner.graphql(
    `query Finance($draft: ID!) {
      all: expenseClaims { edges { node { title status } } }
      toPay: expenseClaims(statuses: [TO_PAY]) { edges { node { title } } }
      expenses { edges { node { merchant } } }
      expense(id: $draft) { id }
    }`,
    { draft: draft.id },
  );
  expect(await seen.json()).toEqual({
    data: {
      all: {
        edges: [
          { node: { title: "Bath trip", status: "SUBMITTED" } },
          { node: { title: "York trip", status: "SUBMITTED" } },
          { node: { title: "Leeds trip", status: "TO_PAY" } },
        ],
      },
      toPay: { edges: [{ node: { title: "Leeds trip" } }] },
      expenses: {
        edges: [
          { node: { merchant: "Bath trip" } },
          { node: { merchant: "York trip" } },
          { node: { merchant: "Leeds trip" } },
        ],
      },
      expense: null,
    },
  });
});

test("an admin adds a category; an employee cannot", async ({ env }) => {
  const { browser: owner } = await env.signInAsOwner();
  const amira = await signInEmployee(env, "Amira");
  const create = `mutation Add { expenses {
    createCategory(input: { name: "Parking", ledgerCode: "7410" }) {
      category { name ledgerCode active } error { __typename }
    }
  } }`;

  expect(await (await owner.graphql(create)).json()).toEqual({
    data: {
      expenses: {
        createCategory: {
          category: { name: "Parking", ledgerCode: "7410", active: true },
          error: null,
        },
      },
    },
  });
  expect(await (await amira.browser.graphql(create)).json()).toMatchObject({
    errors: [{ extensions: { code: "FORBIDDEN" } }],
  });
});

test("an employee records mileage and the second journey splits at 10,000 miles", async ({
  env,
}) => {
  await allowClaimsWithoutAReceipt((await env.signInAsOwner()).browser);
  const amira = await signInEmployee(env, "Amira");
  const first = await recordMileage(amira.browser, {
    spendDate: "2026-12-01",
    origin: "Leeds",
    destination: "York",
    returnJourney: false,
    miles: "9880",
    vehicle: "CAR_OR_VAN",
    passengers: 0,
    purpose: null,
  });
  await amira.browser.graphql(CLAIM, { input: { expenseIds: [first.id], title: null } });

  const journey = await recordMileage(amira.browser, {
    spendDate: "2026-12-05",
    origin: "Leeds",
    destination: "York",
    returnJourney: true,
    miles: "151.0",
    vehicle: "CAR_OR_VAN",
    passengers: 0,
    purpose: null,
  });

  expect(journey).toMatchObject({
    kind: "MILEAGE",
    merchant: null,
    total: { minor: "7375" },
    lines: [
      { miles: "120.0", ratePence: 55, amount: { minor: "6600" }, taxable: { minor: "0" } },
      { miles: "31.0", ratePence: 25, amount: { minor: "775" }, taxable: { minor: "0" } },
    ],
  });
});

test("an employee records a euro dinner at the ECB daily rate and claims it in pounds", async ({
  env,
}) => {
  const { browser: owner } = await env.signInAsOwner();
  await allowClaimsWithoutAReceipt(owner);
  const amira = await signInEmployee(env, "Amira");
  const client = new pg.Client({ connectionString: env.db.url });
  await client.connect();
  await client.query(
    "insert into exchange_rates (currency, date, per_eur) values ('GBP', '2026-12-08', 0.8624000000)",
  );
  await client.end();
  const meals = await categoryId(amira.browser, "Meals");
  const created = await amira.browser.graphql(CREATE_FOREIGN, {
    input: {
      spendDate: "2026-12-08",
      merchant: "Dinner",
      description: null,
      foreign: { currency: "EUR", source: "ECB_DAILY" },
      lines: [{ categoryId: meals, description: null, original: "50.00", vatRate: "STANDARD_20" }],
    },
  });
  const body = await created.json();
  expect(body).toEqual({
    data: {
      expenses: {
        create: {
          expense: {
            id: expect.any(String) as unknown,
            total: { minor: "4312" },
            vat: { minor: "719" },
            foreign: { rate: "0.8624000000", source: "ECB_DAILY", flag: null },
            lines: [{ original: { minor: "5000" } }],
          },
          error: null,
        },
      },
    },
  });
  const expenseId = (body as { data: { expenses: { create: { expense: { id: string } } } } }).data
    .expenses.create.expense.id;
  const claimed = await amira.browser.graphql(CLAIM, {
    input: { expenseIds: [expenseId], title: null },
  });
  expect(await claimed.json()).toMatchObject({
    data: { expenses: { claim: { error: null } } },
  });
  const claims = await amira.browser.graphql(MY_CLAIMS);
  expect(await claims.json()).toMatchObject({
    data: {
      myExpenseClaims: {
        edges: [{ node: { total: { minor: "4312", currency: "GBP" } } }],
      },
    },
  });
});

interface ClaimResponse {
  data: { expenses: { claim: { claim: { id: string } } } };
}

interface MileageExpense {
  id: string;
  kind: string;
  merchant: string | null;
  total: { minor: string };
  lines: {
    miles: string;
    ratePence: number;
    amount: { minor: string };
    taxable: { minor: string };
  }[];
}

interface MileageResponse {
  data: { expenses: { createMileage: { expense: MileageExpense } } };
}

async function allowClaimsWithoutAReceipt(browser: Browser) {
  const raised = await browser.graphql(`mutation { expenses {
    updateSettings(input: { vatRegistered: true, receiptRequiredAbove: "100000.00", maxSpendAgeDays: 3650 }) {
      settings { receiptRequiredAbove { minor } } error { __typename }
    } } }`);
  expect(await raised.json()).toMatchObject({
    data: {
      expenses: {
        updateSettings: {
          error: null,
          settings: { receiptRequiredAbove: { minor: "10000000" } },
        },
      },
    },
  });
}

async function categoryId(browser: Browser, name: string): Promise<string> {
  const listed = await browser.graphql(`{ expenseCategories { id name } }`);
  const { data } = (await listed.json()) as {
    data: { expenseCategories: { id: string; name: string }[] };
  };
  return data.expenseCategories.find((category) => category.name === name)!.id;
}

async function recordExpense(
  browser: Browser,
  merchant: string,
  lines: { categoryId: string; amount: string; vatRate?: string }[],
) {
  const created = await browser.graphql(CREATE, {
    input: {
      spendDate: "2026-12-10",
      merchant,
      description: null,
      lines: lines.map((line) => ({ description: null, vatRate: "STANDARD_20", ...line })),
    },
  });
  const { expense } = (
    (await created.json()) as {
      data: { expenses: { create: { expense: { id: string; total: unknown; vat: unknown } } } };
    }
  ).data.expenses.create;
  return expense;
}

async function recordMileage(
  browser: Browser,
  input: {
    spendDate: string;
    origin: string;
    destination: string;
    returnJourney: boolean;
    miles: string;
    vehicle: "CAR_OR_VAN" | "MOTORCYCLE" | "BICYCLE";
    passengers: number;
    purpose: string | null;
  },
): Promise<MileageExpense> {
  const created = await browser.graphql(CREATE_MILEAGE, { input });
  const { expense } = ((await created.json()) as MileageResponse).data.expenses.createMileage;
  return expense;
}

/** Approves every task that waits for this person. */
async function approveWaitingTasks(browser: Browser) {
  const waiting = await browser.graphql("{ myTasks { needsYou { id } } }");
  const { data } = (await waiting.json()) as { data: { myTasks: { needsYou: { id: string }[] } } };
  const ids = data.myTasks.needsYou.map(({ id }) => id);
  const approved = await browser.graphql(
    "mutation($ids: [ID!]!) { tasks { approve(input: { ids: $ids }) { decidedIds } } }",
    { ids },
  );
  expect(await approved.json()).toEqual({ data: { tasks: { approve: { decidedIds: ids } } } });
}

async function setManager(browser: Browser, employeeId: string, managerId: string) {
  const changed = await browser.graphql(
    `mutation SetManagers($input: EmployeeSetManagersInput!) {
      employees { setManagers(input: $input) { error { __typename } } }
    }`,
    { input: { employeeIds: [employeeId], managerId } },
  );
  expect(await changed.json()).toEqual({ data: { employees: { setManagers: { error: null } } } });
}

async function claimHolders(browser: Browser): Promise<(string | undefined)[]> {
  const listed = await browser.graphql(
    `{ myExpenseClaims { edges { node { approvalHolder { employeeId } } } } }`,
  );
  const { data } = (await listed.json()) as {
    data: {
      myExpenseClaims: { edges: { node: { approvalHolder: { employeeId: string } | null } }[] };
    };
  };
  return data.myExpenseClaims.edges.map(({ node }) => node.approvalHolder?.employeeId);
}
