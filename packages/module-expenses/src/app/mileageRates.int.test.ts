import { ADMIN, expect, expensesEmployee, expensesServices, test } from "#test/support";

test("refuses a company first rate of 1000 pence", async ({ orm }) => {
  const services = expensesServices(orm);

  await expect(
    services.expenses.updateMileageRates(ADMIN, [
      { vehicle: "car_or_van", companyFirstPence: 1000, companyAbovePence: 25 },
    ]),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

test("refuses a negative company first rate", async ({ orm }) => {
  const services = expensesServices(orm);

  await expect(
    services.expenses.updateMileageRates(ADMIN, [
      { vehicle: "car_or_van", companyFirstPence: -1, companyAbovePence: 25 },
    ]),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

test("refuses a fractional company first rate", async ({ orm }) => {
  const services = expensesServices(orm);

  await expect(
    services.expenses.updateMileageRates(ADMIN, [
      { vehicle: "car_or_van", companyFirstPence: 55.5, companyAbovePence: 25 },
    ]),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
});

test("an employee cannot change mileage rates", async ({ orm, seed }) => {
  const services = expensesServices(orm);
  const employee = await expensesEmployee(orm, seed);

  await expect(
    services.expenses.updateMileageRates(employee.ctx, [
      { vehicle: "car_or_van", companyFirstPence: 65, companyAbovePence: 25 },
    ]),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
});

test("an admin changes the company rate and leaves HMRC rates as they were", async ({ orm }) => {
  const services = expensesServices(orm);

  await services.expenses.updateMileageRates(ADMIN, [
    { vehicle: "car_or_van", companyFirstPence: 65, companyAbovePence: 25 },
  ]);
  const rates = await services.expenses.listMileageRates(ADMIN);

  expect(
    rates.find(
      ({ vehicle, effectiveFrom }) => vehicle === "car_or_van" && effectiveFrom === "2026-04-06",
    ),
  ).toMatchObject({
    hmrcFirstPence: 55,
    hmrcAbovePence: 25,
    companyFirstPence: 65,
    companyAbovePence: 25,
  });
  expect(rates.find(({ vehicle }) => vehicle === "motorcycle")).toMatchObject({
    hmrcFirstPence: 24,
    hmrcAbovePence: 24,
  });
});
