import type { SetupPart } from "@broccoli/web-sdk/setup";

import { extensionPoint } from "@/lib/modules";

/** Modules' parts of setup. */
export const setupParts = extensionPoint<SetupPart>("setup");

/** What the modules' setup pages chose, for finishing setup or a self-hosted owner's sign-up. */
export function finishInputOf(parts: readonly SetupPart[]): Record<string, unknown> {
  return Object.fromEntries(parts.flatMap((part) => Object.entries(part.finishInput())));
}
