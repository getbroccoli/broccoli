import type { Orm } from "@getbroccoli/sdk/db";
import type { StoredTextProbe, TestSeed } from "@getbroccoli/api/testing";

import { OWNER } from "./securityContexts";
import { timeOffService } from "./timeOffService";

/** Creates (`type.create`) or changes (`type.change`) a time off type's name through the public write, and reads it back. */
export async function storedTextProbe(
  orm: Orm,
  seed: TestSeed,
  entry: string,
  value: string,
): Promise<StoredTextProbe> {
  const expected = value.trim();
  const service = timeOffService(orm);
  const identity = {
    name: value,
    private: false,
    approvalProcessKey: "manager_approval" as const,
    icon: "sun" as const,
    colour: "green" as const,
    defaultRules: { balance: "no_balance" },
  };
  let id = (await service.listTimeOffTypes(OWNER)).timeOffTypes.find(
    ({ timeOffType }) => timeOffType.typeKey === "other",
  )!.timeOffType.id;
  return {
    expected,
    act: async () => {
      id = (
        entry === "type.create"
          ? await service.createType(OWNER, identity)
          : await service.changeType(OWNER, { ...identity, id })
      ).id;
    },
    read: async () =>
      (await service.listTimeOffTypes(OWNER)).timeOffTypes.find(
        ({ timeOffType }) => timeOffType.id === id,
      )!.timeOffType.name,
  };
}
