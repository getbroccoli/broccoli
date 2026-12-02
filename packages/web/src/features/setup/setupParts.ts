import { extensionPoint } from "@/lib/modules";

/** A module's part of setup, whose own pages the owner fills before finishing. */
export interface SetupPart {
  /** What its pages chose, added to what finishing setup sends. */
  finishInput: () => Record<string, unknown>;
  /** Forgets what its pages chose, once setup finishes. */
  forget: () => void;
}

/** Modules' parts of setup. */
export const setupParts = extensionPoint<SetupPart>("setup");
