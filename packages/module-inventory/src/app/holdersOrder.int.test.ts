import { todayInLondon } from "@getbroccoli/sdk/dates";

import { expect, joinedEmployee, laptopForSam, test } from "#test/support";

test("lists the holders of one day latest first", async ({ orm, seed }) => {
  const { call, manager, laptop, holdings } = await laptopForSam(orm, seed);
  const names = ["Avery", "Blake", "Casey", "Devon"];
  const holders: string[] = [];
  for (const name of names) {
    const { id: holder } = await joinedEmployee(seed, name, "Reed");
    await call(manager, "inventory.handOut", {
      assetId: laptop.id,
      holder,
      from: todayInLondon(),
      conditionOut: "GOOD",
    });
    await call(manager, "inventory.takeBack", {
      assetId: laptop.id,
      outcome: "RETURNED",
      conditionIn: "GOOD",
    });
    holders.unshift(holder);
  }

  expect((await holdings()).map(({ holder }) => holder)).toEqual(holders);
});
