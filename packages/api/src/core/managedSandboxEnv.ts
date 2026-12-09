import { z } from "zod";

import { parseOrigin } from "../utils";
import { SANDBOX_SLOTS, type SandboxSlot } from "./sandboxSites";

export interface ManagedSandboxEnv {
  origins: Partial<Record<SandboxSlot, string>>;
  volumeBytes: number;
}

const sandboxOrigin = z
  .string()
  .regex(/^https:\/\/[^/@?#\\\s]+\/?$/i, "Must be an HTTPS origin")
  .transform((value) => parseOrigin(value))
  .refine(
    (value): value is string => value !== null && !new URL(value).hostname.includes("*"),
    "Must be a fixed HTTPS origin",
  );

export const managedSandboxVariables = {
  /** "1" where the accounts service prepares a slot when this instance asks for one. */
  MANAGED_SANDBOX_SLOT_REQUESTS: z.preprocess(blankAsUnset, z.literal("1").optional()),
  MANAGED_AGENT_SANDBOX_URL: z.preprocess(blankAsUnset, sandboxOrigin.optional()),
  MANAGED_PEOPLE_SANDBOX_URL: z.preprocess(blankAsUnset, sandboxOrigin.optional()),
  MANAGED_SECOND_PEOPLE_SANDBOX_URL: z.preprocess(blankAsUnset, sandboxOrigin.optional()),
  MANAGED_SANDBOX_VOLUME_SIZE: z.preprocess(
    blankAsUnset,
    z
      .string()
      .regex(/^[1-9][0-9]*Gi$/, "Must be a positive whole number of GiB")
      .transform((value) => Number(value.slice(0, -2)) * 1024 ** 3)
      .refine(Number.isSafeInteger, "The volume size is too large")
      .optional(),
  ),
};
export const managedSandboxVariableNames = Object.keys(
  managedSandboxVariables,
) as (keyof typeof managedSandboxVariables)[];

export function checkManagedSandboxes(
  variables: ManagedSandboxVariables,
  refuse: (name: string, message: string) => void,
): void {
  const owners = new Map<string, string>();
  for (const slot of SANDBOX_SLOTS) {
    const name = `MANAGED_${slot}_SANDBOX_URL` as const;
    const origin = variables[name];
    if (origin === undefined) continue;
    const owner = owners.get(origin);
    if (owner) refuse(name, `Must differ from ${owner}`);
    owners.set(origin, name);
  }
  if (owners.size > 0 && variables.MANAGED_SANDBOX_VOLUME_SIZE === undefined) {
    refuse("MANAGED_SANDBOX_VOLUME_SIZE", "Required when a managed sandbox URL is set");
  }
  if (owners.size === 0 && variables.MANAGED_SANDBOX_VOLUME_SIZE !== undefined) {
    refuse("MANAGED_SANDBOX_VOLUME_SIZE", "Requires a managed sandbox URL");
  }
}

export function managedSandboxEnv(
  variables: ManagedSandboxVariables,
): ManagedSandboxEnv | undefined {
  const volumeBytes = variables.MANAGED_SANDBOX_VOLUME_SIZE;
  if (volumeBytes === undefined) return undefined;
  const origins: ManagedSandboxEnv["origins"] = {};
  for (const slot of SANDBOX_SLOTS) {
    const origin = variables[`MANAGED_${slot}_SANDBOX_URL`];
    if (origin !== undefined) origins[slot] = origin;
  }
  return { origins, volumeBytes };
}

type ManagedSandboxVariables = z.output<z.ZodObject<typeof managedSandboxVariables>>;

function blankAsUnset(value: unknown): unknown {
  return typeof value === "string" && value.trim() === "" ? undefined : value;
}
