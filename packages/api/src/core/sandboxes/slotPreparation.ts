import { ApplicationError, type Logger } from "@broccoli/sdk";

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

/** Only the first people slot, which a person's new sandbox needs; the others are set up by hand. */
const PREPARABLE_SLOT: SandboxSlot = "PEOPLE";

export function createSlotPreparation(deps: PreparationDependencies): SlotPreparation {
  const { accountsOrigin, instanceId, credential, composed, logger } = deps;
  const send = deps.fetch ?? fetch;
  const asked = new Set<SandboxSlot>();
  const refused = () =>
    new ApplicationError("UNAVAILABLE", "A sandbox could not be prepared. Try again.");
  return {
    canPrepare: (slot) => slot === PREPARABLE_SLOT && !composed.includes(slot),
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
  };
}
