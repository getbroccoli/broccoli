import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import type { Deployment } from "../env";
import { readInstanceCredential } from "../instance";
import { SLOT_NAMES, type SandboxSlot } from "./domain";

/**
 * Where a managed instance without a slot gets one: it asks the accounts service, which prepares
 * the slot's place to run, and the instance restarts with it. Nothing outside the sandbox
 * module shows the word "slot"; an owner or an agent only asks for a sandbox.
 */
export interface SlotPreparation {
  /** Whether a slot this installation lacks can be asked for. */
  canPrepare(slot: SandboxSlot): boolean;
  /** Whether this process asked for the slot already; a restart with the slot ends the wait. */
  isBeingPrepared(slot: SandboxSlot): boolean;
  /** Asks for the slot; repeating it is safe. */
  prepare(slot: SandboxSlot): Promise<void>;
  /** Asks for the slot, then tells the caller to retry once it is ready. */
  prepareThenAskToRetry(slot: SandboxSlot): Promise<never>;
}

interface PreparationDependencies {
  accountsOrigin: string;
  instanceId: string;
  /** The instance's own credential; null before its init. */
  credential: () => Promise<string | null>;
  /** Slots this installation already serves. */
  composed: readonly SandboxSlot[];
  logger: Logger;
  fetch?: typeof fetch;
}

const PREPARATION_TIMEOUT_MS = 20_000;

/** The slots a person's or an agent's new sandbox needs; the second people slot is set up by hand. */
const PREPARABLE_SLOTS: readonly SandboxSlot[] = ["PEOPLE", "AGENT"];

export function createSlotPreparation(deps: PreparationDependencies): SlotPreparation {
  const { accountsOrigin, instanceId, credential, composed, logger } = deps;
  const send = deps.fetch ?? fetch;
  const asked = new Set<SandboxSlot>();
  const refused = () =>
    new ApplicationError("UNAVAILABLE", "A sandbox could not be prepared. Try again.");
  const preparation: SlotPreparation = {
    canPrepare: (slot) => PREPARABLE_SLOTS.includes(slot) && !composed.includes(slot),
    isBeingPrepared: (slot) => asked.has(slot),
    async prepare(slot) {
      if (composed.includes(slot) || asked.has(slot)) return;
      const token = await credential();
      if (token === null) throw refused();
      let status: number;
      try {
        const response = await send(`${accountsOrigin}/instances/${instanceId}/sandbox-slots`, {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ slot: SLOT_NAMES[slot] }),
          redirect: "error",
          signal: AbortSignal.timeout(PREPARATION_TIMEOUT_MS),
        });
        status = response.status;
      } catch (error) {
        logger.warn(
          { instanceId, slot, kind: (error as Error).name },
          "Sandbox slot request failed",
        );
        throw refused();
      }
      logger.info({ instanceId, slot, status }, "Sandbox slot requested");
      if (status === 409) {
        throw new ApplicationError(
          "UNAVAILABLE",
          "This installation has reached its limit of places to run sandboxes.",
        );
      }
      if (status !== 202) throw refused();
      asked.add(slot);
    },
    async prepareThenAskToRetry(slot) {
      await preparation.prepare(slot);
      throw new ApplicationError(
        "UNAVAILABLE",
        "Preparing a place to run the sandbox. This takes about a minute. Try again shortly.",
      );
    },
  };
  return preparation;
}

/** The preparation a managed instance offers when its deployment allows slot requests. */
export function managedSlotPreparation(
  core: Pick<ModuleDependencies, "orm" | "secretBox" | "logger">,
  deployment: Deployment,
  composed: readonly SandboxSlot[],
): SlotPreparation | undefined {
  return deployment.mode === "managed" && deployment.sandboxSlotRequests
    ? createSlotPreparation({
        accountsOrigin: deployment.accountsOrigin,
        instanceId: deployment.instanceId,
        credential: () => readInstanceCredential(core.orm, core.secretBox),
        composed,
        logger: core.logger,
      })
    : undefined;
}
