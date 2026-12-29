import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";

import {
  type Browser,
  databaseFor,
  expect,
  signInEmployee,
  test,
  type TestEnv,
} from "#test/support";

const EXPORT_PATH = "/api/record-exports";

test("Finance downloads claims as Sage 50 bills, and again from past exports", async ({ env }) => {
  const { owner, claimId } = await claimToPay(env);

  const response = await owner.post(EXPORT_PATH, {
    format: "expenses.sage_50",
    recordIds: [claimId],
  });

  expect(response.status).toBe(200);
  expect(response.headers.get("content-disposition")).toContain('filename="sage-50.csv"');
  const file = await response.text();
  expect(file).toContain(",Mileage,5.50,");
  const past = await owner.graphql(
    `{ pastRecordExports(recordType: "expenses.Claim") { edges { node { id recordCount } } } }`,
  );
  const { edges } = ((await past.json()) as PastExports).data.pastRecordExports;
  expect(edges).toMatchObject([{ node: { recordCount: 1 } }]);
  const again = await owner.post(`${EXPORT_PATH}/${edges[0]!.node.id}/file`, {});
  expect(again.headers.get("x-missing-records")).toBe("0");
  expect(await again.text()).toBe(file);
});

test("answers with the format's own sentence when a problem stops the file", async ({ env }) => {
  const { owner, claimId } = await claimToPay(env, "submitted");

  const response = await owner.post(EXPORT_PATH, {
    format: "expenses.sage_50",
    recordIds: [claimId],
  });

  expect(response.status).toBe(409);
  const { error } = (await response.json()) as { error: string };
  expect(error).toContain("approv");
});

test("previews an export that leaves out 10,000 records", async ({ env }) => {
  const { owner, claimId } = await claimToPay(env);

  const response = await owner.graphql(
    `query Preview($selection: RecordExportSelection!) { recordExportPreview(selection: $selection) { recordCount } }`,
    {
      selection: {
        format: "expenses.sage_50",
        recordIds: [claimId],
        leaveOutRecordIds: Array.from({ length: 10_000 }, () => randomUUID()),
      },
    },
  );

  expect(await response.json()).toEqual({ data: { recordExportPreview: { recordCount: 1 } } });
});

/** The owner's browser and Amira's mileage claim, approved unless `status` says it waits. */
async function claimToPay(env: TestEnv, status: "submitted" | "to_pay" = "to_pay") {
  const { browser: owner } = await env.signInAsOwner();
  const { browser: amira } = await signInEmployee(env, "Amira");
  const expenseId = await createMileage(amira);
  const claimed = await amira.graphql(
    `mutation Claim($id: ID!) { expenses { claim(input: { expenseIds: [$id], title: null }) { claim { id } } } }`,
    { id: expenseId },
  );
  const claimId = ((await claimed.json()) as Claimed).data.expenses.claim.claim.id;
  if (status === "to_pay") {
    const orm = databaseFor(env);
    await orm.execute(sql`update expenses set status = 'approved' where id = ${expenseId}`);
    await orm.execute(sql`update expense_claims set status = 'to_pay' where id = ${claimId}`);
  }
  return { owner, claimId };
}

/** A 10 mile trip, which needs no receipt. */
async function createMileage(browser: Browser): Promise<string> {
  const created = await browser.graphql(
    `mutation Create($input: MileageInput!) { expenses { createMileage(input: $input) { expense { id } } } }`,
    {
      input: {
        spendDate: "2026-12-08",
        origin: "Leeds",
        destination: "York",
        returnJourney: false,
        miles: "10",
        vehicle: "CAR_OR_VAN",
        passengers: 0,
        purpose: "Client visit",
      },
    },
  );
  return ((await created.json()) as CreatedExpense).data.expenses.createMileage.expense.id;
}

type CreatedExpense = { data: { expenses: { createMileage: { expense: { id: string } } } } };
type Claimed = { data: { expenses: { claim: { claim: { id: string } } } } };
type PastExports = {
  data: { pastRecordExports: { edges: { node: { id: string } }[] } };
};
