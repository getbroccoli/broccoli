import { todayInLondon } from "@getbroccoli/sdk/dates";
import type { Orm } from "@getbroccoli/sdk/db";
import { createRecordHistoryReaderService, SYSTEM, type TestSeed } from "@getbroccoli/api/testing";

import { HOLDERS_ORDER, OVERDUE } from "../../src/app";
import { inventory } from "./inventory";

/** Inventory with a manager, a joined Sam Carter, a London office and a good laptop in stock. */
export async function laptopForSam(orm: Orm, seed: TestSeed) {
  const today = todayInLondon();
  await seed.mailSettings();
  const kit = await inventory(orm, seed);
  const manager = await kit.as("inventory.MANAGER");
  const sam = await joinedEmployee(seed, "Sam", "Carter");
  const london = await seed.location("London office");
  const laptop = await kit.addAsset(manager, { condition: "GOOD" });
  const readAsset = async () =>
    (await kit.ports.readRecordsByIds(manager, "inventory.Asset", [laptop.id]))[0]!.values;
  /** The laptop's holdings in the order its page lists them. */
  const holdings = async () =>
    (
      await kit.ports.listRecords(manager, "inventory.Holding", {
        filter: [{ field: "asset", inJson: [laptop.id] }],
        order: HOLDERS_ORDER,
      })
    ).edges.map(({ node }) => node.values);
  /** The assets the Overdue view lists. */
  const overdue = async () =>
    (
      await kit.ports.listRecords(manager, "inventory.Asset", {
        filter: OVERDUE.map(({ field, in: values, notIn, from, to }) => ({
          field,
          ...(values && { inJson: values }),
          ...(notIn && { notInJson: [today] }),
          ...(from !== undefined && { fromJson: from, toJson: to && today }),
        })),
      })
    ).edges.map(({ node }) => node.id);
  /** Each sent email as its recipient reads it. */
  const delivered = async () => {
    await kit.flow.deliver();
    return kit.flow.mail.messages.map((message) => ({
      to: message.to,
      ...message.template.render(message.values),
    }));
  };
  const history = async () =>
    (
      await createRecordHistoryReaderService(orm, kit.registry).readHistory(
        SYSTEM,
        "inventory.Asset",
        laptop.id,
        {},
      )
    ).edges.map(({ node }) => node);
  return { ...kit, manager, sam, london, laptop, readAsset, holdings, overdue, delivered, history };
}

/** An employee with a sign-in of their own, so emails reach them. */
export async function joinedEmployee(seed: TestSeed, firstName: string, lastName: string) {
  const name = firstName.toLowerCase();
  const user = await seed.user({ email: `${name}.personal@example.com` });
  return seed.employee({ firstName, lastName, email: `${name}@example.com`, userId: user.id });
}
