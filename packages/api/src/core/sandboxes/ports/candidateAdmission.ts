import type { SandboxSlot } from "../domain";

/**
 * Whether a slot may run candidate code, meaning a build with module packages. Every transition
 * to such a build asks before it writes anything; a refusal is an `ApplicationError`.
 */
export interface CandidateAdmission {
  requireAdmitted(slot: SandboxSlot): Promise<void>;
}
