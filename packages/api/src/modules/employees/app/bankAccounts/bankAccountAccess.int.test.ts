import type { Orm } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { actingAs, ADMIN, bankAccountService, expect, OWNER, signedIn, test } from "#test/support";

import { assembleProfiles } from "../../../../core/security";

test("a person reads and may change their own bank details", async ({ orm, seed }) => {
  const aisha = await seed.employee();
  await saveAishaAccount(orm, aisha.id);
  const own = signedIn(orm, { employeeId: aisha.id, profiles: ["EMPLOYEE"] });

  const details = await bankAccountService(orm).readBankDetails(own, [aisha.id]);

  expect(details.get(aisha.id)).toMatchObject({
    account: { accountNumber: "31261234" },
    canChange: true,
  });
});

test("a manager reads none of a report's bank details", async ({ orm, seed }) => {
  const manager = await seed.employee();
  const aisha = await seed.employee();
  await seed.manager(aisha.id, manager.id);
  await saveAishaAccount(orm, aisha.id);
  const ctx = signedIn(orm, { employeeId: manager.id, profiles: ["EMPLOYEE"] });

  const details = await bankAccountService(orm).readBankDetails(ctx, [aisha.id]);

  expect(details.has(aisha.id)).toBe(false);
});

test("a manager may not change a report's bank details", async ({ orm, seed }) => {
  const manager = await seed.employee();
  const aisha = await seed.employee();
  await seed.manager(aisha.id, manager.id);
  const ctx = signedIn(orm, { employeeId: manager.id, profiles: ["EMPLOYEE"] });

  await expect(saveAishaAccount(orm, aisha.id, ctx)).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("another employee reads none of a person's bank details", async ({ orm, seed }) => {
  const colleague = await seed.employee();
  const aisha = await seed.employee();
  await saveAishaAccount(orm, aisha.id);
  const ctx = signedIn(orm, { employeeId: colleague.id, profiles: ["EMPLOYEE"] });

  const details = await bankAccountService(orm).readBankDetails(ctx, [aisha.id]);

  expect(details.has(aisha.id)).toBe(false);
});

test("another employee may not change a person's bank details", async ({ orm, seed }) => {
  const colleague = await seed.employee();
  const aisha = await seed.employee();
  const ctx = signedIn(orm, { employeeId: colleague.id, profiles: ["EMPLOYEE"] });

  await expect(saveAishaAccount(orm, aisha.id, ctx)).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test.for([
  ["ADMIN", ADMIN],
  ["OWNER", OWNER],
] as const)("%s changes and reads a person's bank details", async ([, ctx], { orm, seed }) => {
  const aisha = await seed.employee();

  await saveAishaAccount(orm, aisha.id, ctx);

  expect(
    (await bankAccountService(orm).readBankDetails(ctx, [aisha.id])).get(aisha.id),
  ).toMatchObject({ account: { accountNumber: "31261234" }, canChange: true });
});

test("acting as the person may not change their bank details", async ({ orm, seed }) => {
  const aisha = await seed.employee();
  const acting = actingAs(orm, { actor: OWNER, employeeId: aisha.id });

  await expect(saveAishaAccount(orm, aisha.id, acting)).rejects.toMatchObject({
    code: "FORBIDDEN",
    message: "Stop acting as someone else to do this.",
  });
});

test("a holder of a module profile's core grant reads a person's bank details but may not change them", async ({
  orm,
  seed,
}) => {
  const lena = await seed.employee();
  const aisha = await seed.employee();
  await saveAishaAccount(orm, aisha.id);
  const finance = financeHolder(orm, lena.id, assembleProfiles([FINANCE_MODULE], []));

  const details = await bankAccountService(orm).readBankDetails(finance, [aisha.id]);

  expect(details.get(aisha.id)).toMatchObject({
    account: { accountNumber: "31261234" },
    canChange: false,
  });
});

test("a holder of a module profile's core grant may not save bank details", async ({
  orm,
  seed,
}) => {
  const lena = await seed.employee();
  const aisha = await seed.employee();
  const finance = financeHolder(orm, lena.id, assembleProfiles([FINANCE_MODULE], []));

  await expect(saveAishaAccount(orm, aisha.id, finance)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

test("the module profile's holder reads no bank details while its module is not loaded", async ({
  orm,
  seed,
}) => {
  const lena = await seed.employee();
  const aisha = await seed.employee();
  await saveAishaAccount(orm, aisha.id);
  const finance = financeHolder(orm, lena.id);

  const details = await bankAccountService(orm).readBankDetails(finance, [aisha.id]);

  expect(details.has(aisha.id)).toBe(false);
});

const FINANCE_MODULE = {
  id: "acme.test",
  permissions: {
    profiles: [
      {
        key: "acme.test.FINANCE",
        label: "Finance",
        description: "Reads everyone's bank details.",
        grants: [],
        coreGrants: [
          {
            key: "acme.test.bank_account.read.all",
            object: "bank_account",
            actions: ["read"],
            scope: "all",
          },
        ],
      },
    ],
  },
};

function financeHolder(
  orm: Orm,
  employeeId: string,
  definitions?: ReturnType<typeof assembleProfiles>,
) {
  return signedIn(orm, { employeeId, profiles: ["EMPLOYEE", "acme.test.FINANCE"], definitions });
}

function saveAishaAccount(orm: Orm, employeeId: string, ctx: SecurityContext = OWNER) {
  return bankAccountService(orm).setBankAccount(ctx, {
    id: employeeId,
    account: { accountName: "Aisha Begum", sortCode: "20-15-75", accountNumber: "31261234" },
  });
}
