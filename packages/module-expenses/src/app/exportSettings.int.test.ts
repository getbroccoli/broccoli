import { ADMIN, expect, expensesServices, financeEmployee, test } from "#test/support";

const PAY_FROM = {
  payFromName: "Acme Corp",
  payFromSortCode: "20-15-75",
  payFromAccountNumber: "1234 5678",
};

test("an admin sets some export settings and keeps the others", async ({ orm }) => {
  const { exportSettings } = expensesServices(orm);
  await exportSettings.update(ADMIN, PAY_FROM);

  await exportSettings.update(ADMIN, { sage50Standard20: "t1", mileageLedgerCode: " 7405 " });

  expect(await exportSettings.read(ADMIN)).toEqual({
    payFromName: "Acme Corp",
    payFromSortCode: "201575",
    payFromAccountNumber: "12345678",
    bacsServiceUserNumber: null,
    mileageLedgerCode: "7405",
    perDiemLedgerCode: null,
    sage50Standard20: "T1",
    sage50Reduced5: null,
    sage50ZeroRated: null,
    sage50NoVat: null,
  });
});

test("blank text clears the account the company pays from", async ({ orm }) => {
  const { exportSettings } = expensesServices(orm);
  await exportSettings.update(ADMIN, PAY_FROM);

  const cleared = await exportSettings.update(ADMIN, {
    payFromName: "",
    payFromSortCode: "",
    payFromAccountNumber: "",
  });

  expect(cleared.payFromAccountNumber).toBeNull();
});

test("refuses half an account and a code that is not one", async ({ orm }) => {
  const { exportSettings } = expensesServices(orm);

  await expect(
    exportSettings.update(ADMIN, {
      ...PAY_FROM,
      payFromSortCode: "",
      payFromAccountNumber: "123",
      sage50NoVat: "9",
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [
      { field: "payFromAccountNumber", code: "invalid" },
      { field: "sage50NoVat", code: "invalid" },
      { field: "payFromSortCode", code: "required" },
    ],
  });
});

test("Finance cannot read the export settings", async ({ orm, seed }) => {
  const { exportSettings } = expensesServices(orm);
  const finance = await financeEmployee(orm, seed);

  await expect(exportSettings.read(finance.ctx)).rejects.toMatchObject({ code: "FORBIDDEN" });
});
