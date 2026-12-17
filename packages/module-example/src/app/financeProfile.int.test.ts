import type { Orm } from "@getbroccoli/sdk/db";

import {
  bankAccountService,
  employeesHandle,
  exampleModule,
  exampleProfiles,
  expect,
  OWNER,
  recordsHandle,
  signedIn,
  test,
} from "#test/support";

test("a Finance holder reads a person's bank details", async ({ orm, seed }) => {
  const lena = await seed.employee({ firstName: "Lena" });
  const aisha = await seed.employee({ firstName: "Aisha" });
  await saveAishaAccount(orm, aisha.id);
  const finance = signedIn(orm, {
    employeeId: lena.id,
    profiles: ["EMPLOYEE", "acme.example.FINANCE"],
    definitions: profilesOn(orm),
  });

  const details = await bankAccountService(orm).readBankDetails(finance, [aisha.id]);

  expect(details.get(aisha.id)).toMatchObject({
    account: { sortCode: "201575", accountNumber: "31261234" },
    canChange: false,
  });
});

test("a person's manager reads none of their bank details", async ({ orm, seed }) => {
  const tom = await seed.employee({ firstName: "Tom" });
  const aisha = await seed.employee({ firstName: "Aisha" });
  await seed.manager(aisha.id, tom.id);
  await saveAishaAccount(orm, aisha.id);
  const manager = signedIn(orm, {
    employeeId: tom.id,
    profiles: ["EMPLOYEE"],
    definitions: profilesOn(orm),
  });

  const details = await bankAccountService(orm).readBankDetails(manager, [aisha.id]);

  expect(details.has(aisha.id)).toBe(false);
});

function profilesOn(orm: Orm) {
  return exampleProfiles(
    exampleModule.create({ orm, employees: employeesHandle(orm), records: recordsHandle(orm) }),
  );
}

function saveAishaAccount(orm: Orm, employeeId: string) {
  return bankAccountService(orm).setBankAccount(OWNER, {
    id: employeeId,
    account: { accountName: "Aisha Begum", sortCode: "20-15-75", accountNumber: "31261234" },
  });
}
