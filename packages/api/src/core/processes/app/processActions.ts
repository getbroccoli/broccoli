import type { ProcessActionRegistration } from "@broccoli/sdk/processes";

export type {
  ProcessActionContext,
  ProcessActionRegistration,
  ProcessActionRegistrations,
  ProcessActions,
} from "@broccoli/sdk/processes";

/** Every registered action by name, as processes looks one up for a step. */
export type RegisteredActions = Readonly<Record<string, ProcessActionRegistration<unknown>>>;
