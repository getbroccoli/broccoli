import type { Grant } from "@getbroccoli/sdk/security";

import type { TestSeed } from "./testSeed";

export async function reportingLine(seed: TestSeed) {
  const boss = await seed.employee({ firstName: "Boss" });
  const mia = await seed.employee({ firstName: "Mia" });
  const ann = await seed.employee({ firstName: "Ann" });
  const leo = await seed.employee({ firstName: "Leo" });
  await seed.employee({ firstName: "Zed" });
  await seed.manager(mia.id, boss.id);
  await seed.manager(ann.id, mia.id);
  await seed.manager(leo.id, ann.id);
  return { boss, mia, ann, leo };
}

export const READ_SELF: Grant = {
  key: "employee.read.self",
  object: "employee",
  actions: ["read"],
  scope: "self",
};
export const READ_REPORTS: Grant = {
  key: "employee.read.reports",
  object: "employee",
  actions: ["read"],
  scope: "all_reports",
};
export const READ_MANAGERS: Grant = {
  key: "employee.read.managers",
  object: "employee",
  actions: ["read"],
  scope: "managers",
};
