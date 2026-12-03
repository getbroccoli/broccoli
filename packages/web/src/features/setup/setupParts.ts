import { extensionPoint } from "@/lib/modules";

import type { ModuleSetupPage } from "./SetupLayout/setupSteps";

/** A module's part of setup, whose own pages the owner fills before finishing. */
export interface SetupPart {
  /** Its own page, after Approve and before Who. */
  page: ModuleSetupPage;
  /** What its pages chose, added to what finishing setup sends. */
  finishInput: () => Record<string, unknown>;
  /** The same, as a self-hosted owner's sign-up takes it, when that differs. */
  ownerInput?: () => Record<string, unknown>;
  /** Forgets what its pages chose, once setup finishes. */
  forget: () => void;
}

/** Modules' parts of setup. */
export const setupParts = extensionPoint<SetupPart>("setup");

/** What the modules' setup pages chose, for finishing setup. */
export function finishInputOf(parts: readonly SetupPart[]): Record<string, unknown> {
  return Object.fromEntries(parts.flatMap((part) => Object.entries(part.finishInput())));
}

/** What the modules' setup pages chose, for a self-hosted owner's sign-up. */
export function ownerInputOf(parts: readonly SetupPart[]): Record<string, unknown> {
  return Object.fromEntries(
    parts.flatMap((part) => Object.entries((part.ownerInput ?? part.finishInput)())),
  );
}
