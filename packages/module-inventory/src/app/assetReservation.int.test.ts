import { addDays, type CalendarDate, formatDay, todayInLondon } from "@getbroccoli/sdk/dates";
import { type Orm, sql } from "@getbroccoli/sdk/db";
import type { TestSeed } from "@getbroccoli/api/testing";

import {
  createLogger,
  expect,
  handOut,
  laptopForSam,
  recordAttachmentService,
  seedEmploymentEnd,
  test,
} from "#test/support";

import { handOutReservedJob } from "./handOutReservedJob";

const TODAY = todayInLondon();
const NEXT_WEEK = addDays(TODAY, 7);
const NEXT_MONTH = addDays(TODAY, 30);
const LATER = addDays(TODAY, 60);

test("a hand out from next week reserves the laptop for Sam, who gets nothing yet", async ({
  orm,
  seed,
}) => {
  const { call, reserve, readAsset, holdings, history, delivered, manager, sam, london, laptop } =
    await reservableLaptop(orm, seed);
  await call(manager, "inventory.setAssetLocation", { assetId: laptop.id, location: london.id });

  await reserve({ returnBy: NEXT_MONTH, conditionOut: "NEW" });

  expect(await readAsset()).toMatchObject({
    status: "RESERVED",
    reservedFor: sam.id,
    reservedFrom: NEXT_WEEK,
    returnBy: NEXT_MONTH,
    condition: "NEW",
    location: london.id,
    holder: null,
    holderSince: null,
  });
  expect(await holdings()).toEqual([]);
  expect(await delivered()).toEqual([]);
  expect((await history())[0]).toMatchObject({
    cause: { kind: "inventory.reserved" },
    reason: `Reserved for Sam Carter from ${formatDay(NEXT_WEEK)}`,
  });
});

test("a reservation without a condition keeps the one on record", async ({ orm, seed }) => {
  const { reserve, readAsset } = await reservableLaptop(orm, seed);

  await reserve({ conditionOut: null });

  expect(await readAsset()).toMatchObject({ status: "RESERVED", condition: "GOOD" });
});

test("a reserved laptop can't be given to anyone else", async ({ orm, seed }) => {
  const { call, reserve, readAsset, manager, sam, laptop } = await reservableLaptop(orm, seed);
  const joe = await seed.employee();
  await reserve();
  const message = `Reserved for Sam Carter from ${formatDay(NEXT_WEEK)}. Cancel the reservation first.`;

  for (const from of [null, NEXT_MONTH]) {
    await expect(
      call(manager, "inventory.handOut", {
        assetId: laptop.id,
        holder: joe.id,
        from,
        conditionOut: "GOOD",
      }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "holder", message }],
    });
  }
  expect(await readAsset()).toMatchObject({ status: "RESERVED", reservedFor: sam.id });
});

test("a later hand out to the same person moves the reservation", async ({ orm, seed }) => {
  const { reserve, readAsset, history } = await reservableLaptop(orm, seed);
  await reserve({ returnBy: LATER });

  await reserve({ from: NEXT_MONTH });

  expect(await readAsset()).toMatchObject({
    status: "RESERVED",
    reservedFrom: NEXT_MONTH,
    returnBy: LATER,
  });
  // No name: a later holder reads this line, and nothing in it hides whose reservation it was.
  expect((await history())[0]).toMatchObject({
    reason: `Reservation changed, now from ${formatDay(NEXT_MONTH)}`,
  });
});

test("the person it is reserved for can have it early", async ({ orm, seed }) => {
  const { reserve, readAsset, delivered, sam } = await reservableLaptop(orm, seed);
  await reserve({ returnBy: NEXT_MONTH });

  await reserve({ from: null });

  expect(await readAsset()).toMatchObject({
    status: "ASSIGNED",
    holder: sam.id,
    holderSince: TODAY,
    returnBy: NEXT_MONTH,
    reservedFor: null,
    reservedFrom: null,
  });
  expect(await delivered()).toHaveLength(1);
});

test("cancelling puts the laptop back in stock where it was", async ({ orm, seed }) => {
  const { call, reserve, readAsset, history, manager, london, laptop } = await reservableLaptop(
    orm,
    seed,
  );
  await call(manager, "inventory.setAssetLocation", { assetId: laptop.id, location: london.id });
  await reserve({ returnBy: NEXT_MONTH });

  await call(manager, "inventory.cancelReservation", { assetId: laptop.id });

  expect(await readAsset()).toMatchObject({
    status: "IN_STOCK",
    location: london.id,
    returnBy: null,
    reservedFor: null,
    reservedFrom: null,
  });
  expect((await history())[0]).toMatchObject({
    cause: { kind: "inventory.reservation_cancelled" },
    reason: "Reservation for Sam Carter cancelled",
  });
});

test("a reserved laptop can't be deleted", async ({ orm, seed }) => {
  const { call, reserve, asAdmin, laptop } = await reservableLaptop(orm, seed);
  await reserve();

  await expect(
    call(await asAdmin(), "inventory.deleteAsset", { assetId: laptop.id }),
  ).rejects.toThrow("This action isn't available");
});

test("on the day, the laptop becomes Sam's and Sam is emailed once", async ({ orm, seed }) => {
  const { reserve, runJob, readAsset, holdings, history, delivered, sam } = await reservableLaptop(
    orm,
    seed,
  );
  await reserve({ returnBy: NEXT_MONTH });

  await runJob(addDays(NEXT_WEEK, -1));
  expect(await readAsset()).toMatchObject({ status: "RESERVED" });
  // The morning of the day was missed: the next run catches up.
  await runJob(addDays(NEXT_WEEK, 1));
  await runJob(addDays(NEXT_WEEK, 1));

  expect(await readAsset()).toMatchObject({
    status: "ASSIGNED",
    holder: sam.id,
    holderSince: NEXT_WEEK,
    returnBy: NEXT_MONTH,
    location: null,
    reservedFor: null,
    reservedFrom: null,
  });
  expect(await holdings()).toEqual([
    expect.objectContaining({ holder: sam.id, from: NEXT_WEEK, until: null }),
  ]);
  expect((await history())[0]).toMatchObject({ reason: "Handed out to Sam Carter" });
  expect(await delivered()).toEqual([
    expect.objectContaining({ to: sam.email, subject: "Laptop · 00001 was handed to you" }),
  ]);
});

test("a file added while the laptop was reserved stays hidden from Sam", async ({ orm, seed }) => {
  const { reserve, runJob, registry, manager, laptop, sam, as } = await reservableLaptop(orm, seed);
  const files = recordAttachmentService(orm, registry);
  const attach = (name: string) =>
    files.add(manager, {
      recordType: "inventory.Asset",
      recordId: laptop.id,
      name,
      bytes: Buffer.from("Repair note"),
    });
  await reserve();
  await attach("before.txt");
  await runJob(NEXT_WEEK);
  await attach("after.txt");

  const page = await files.list(await as("EMPLOYEE", sam.id), "inventory.Asset", laptop.id, {});

  expect(page.edges.map(({ node }) => node.name)).toEqual(["after.txt"]);
});

test.for([
  {
    given: "was removed",
    leave: (orm: Orm, id: string) =>
      orm.execute(sql`delete from employees where id = ${id}`).then(() => {}),
  },
  {
    given: "left before the day",
    leave: (orm: Orm, id: string) => seedEmploymentEnd(orm, id, addDays(NEXT_WEEK, -1)),
  },
])(
  "on the day, the laptop goes back in stock when its person $given",
  async ({ leave }, { orm, seed }) => {
    const { reserve, runJob, readAsset, holdings, history } = await reservableLaptop(orm, seed);
    const starter = await seed.employee();
    await reserve({ holder: starter.id });
    await leave(orm, starter.id);

    await runJob(NEXT_WEEK);

    expect(await readAsset()).toMatchObject({
      status: "IN_STOCK",
      reservedFor: null,
      reservedFrom: null,
    });
    expect(await holdings()).toEqual([]);
    expect((await history())[0]).toMatchObject({
      reason: "Reservation cancelled: the person is no longer here",
    });
  },
);

test("one laptop that can't be handed over doesn't hold up the others", async ({ orm, seed }) => {
  const kit = await reservableLaptop(orm, seed);
  const { addAsset, call, manager, sam, laptop, reserve, runJob, ports } = kit;
  const phone = await addAsset(manager, { name: "Phone" });
  await reserve();
  await call(manager, "inventory.handOut", {
    assetId: phone.id,
    holder: sam.id,
    from: NEXT_WEEK,
    conditionOut: "GOOD",
  });
  // An open holding the asset doesn't know about, so opening a second one fails.
  await handOut(orm, laptop.id, sam.id);
  await orm.execute(
    sql`update inventory_assets set status = 'RESERVED', holder_id = null where id = ${laptop.id}`,
  );

  await runJob(NEXT_WEEK);

  const [first, second] = await ports.readRecordsByIds(manager, "inventory.Asset", [
    laptop.id,
    phone.id,
  ]);
  expect(first!.values).toMatchObject({ status: "RESERVED" });
  expect(second!.values).toMatchObject({ status: "ASSIGNED", holder: sam.id });
});

/** The in-stock laptop with a hand out from next week to Sam, and the daily job on a given day. */
async function reservableLaptop(orm: Orm, seed: TestSeed) {
  const kit = await laptopForSam(orm, seed);
  const reserve = (values: Record<string, unknown> = {}) =>
    kit.call(kit.manager, "inventory.handOut", {
      assetId: kit.laptop.id,
      holder: kit.sam.id,
      from: NEXT_WEEK,
      conditionOut: "GOOD",
      ...values,
    });
  const runJob = (today: CalendarDate) =>
    handOutReservedJob({
      orm,
      transact: kit.transact,
      logger: createLogger("silent"),
      records: kit.records,
      employees: kit.employees,
      notifications: kit.notifications,
      today: () => today,
    })["inventory.handOutReserved"]!.run({});
  return { ...kit, reserve, runJob };
}
