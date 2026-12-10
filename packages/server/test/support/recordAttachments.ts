import { todayInLondon } from "@getbroccoli/sdk/dates";
import { seedItem } from "@getbroccoli/module-example/testing";
import { type TestEnv } from "@getbroccoli/api/testing";

import { databaseFor } from "./manualProcessBrowser";
import { signInEmployee } from "./timeOffRequestBrowser";

/** The example module's item record type, whose attachments the e2e tests cover. */
export const ITEM_TYPE = "acme.example.Item";

/** Ana, who coordinates items, Sam, whose item it is, and that item. */
export async function itemForSam(env: TestEnv) {
  await env.seed.owner();
  const ana = await signInEmployee(env, "Ana", ["acme.example.COORDINATOR"]);
  const sam = await signInEmployee(env, "Sam");
  const orm = databaseFor(env);
  const item = await seedItem(orm, { reference: "I-1", date: todayInLondon(), assigneeId: sam.id });
  return { ana, sam, orm, item };
}

/** The route that uploads a file as an item's attachment. */
export function uploadPath(id: string, name = "plan.pdf") {
  return `/api/record-attachments?${new URLSearchParams({ recordType: ITEM_TYPE, recordId: id, name }).toString()}`;
}
