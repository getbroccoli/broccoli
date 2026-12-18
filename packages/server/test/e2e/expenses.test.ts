import { expect, signInEmployee, test, type Browser } from "#test/support";

const CREATE = `mutation Create($input: ExpenseCreateInput!) { expenses {
  create(input: $input) {
    expense { id total { minor } vat { minor } access { canUpdate canDelete } }
    error { __typename }
  }
} }`;

const CLAIM = `mutation Claim($input: ExpenseClaimInput!) { expenses {
  claim(input: $input) { claim { id } error { __typename } }
} }`;

const MY_CLAIMS = `{ myExpenseClaims {
  edges { node { title status total { minor currency } expenses { merchant status } } }
} }`;

test("an employee adds two receipts, claims them with a title, sees it submitted and withdraws it", async ({
  env,
}) => {
  await env.seed.owner();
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
                { merchant: "Pret", status: "SUBMITTED" },
                { merchant: "Premier Inn", status: "SUBMITTED" },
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

interface ClaimResponse {
  data: { expenses: { claim: { claim: { id: string } } } };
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
