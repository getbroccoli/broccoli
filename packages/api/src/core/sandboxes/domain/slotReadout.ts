import type { SandboxSlotReadout } from "./sandboxValues";

/** A runner is connected while its last accepted control call is at most this old, as its own health. */
export const RUNNER_CONTACT_WITHIN_MS = 15_000;

/** The slot's readout: whether this installation has it, its runner answers and it is taken. */
export function slotReadout({
  composed,
  busy,
  lastContactAt,
  now,
}: {
  composed: boolean;
  busy: boolean;
  lastContactAt: Date | null;
  now: Date;
}): SandboxSlotReadout {
  if (!composed) return "SLOT_NOT_SET_UP";
  if (!lastContactAt || now.getTime() - lastContactAt.getTime() > RUNNER_CONTACT_WITHIN_MS) {
    return "RUNNER_NOT_CONNECTED";
  }
  return busy ? "SLOT_BUSY" : "SLOT_FREE";
}
