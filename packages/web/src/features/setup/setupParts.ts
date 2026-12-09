import type { SetupPart } from "@getbroccoli/web-sdk/setup";

import { extensionPoint } from "@/lib/modules";

/** Modules' parts of setup. */
export const setupParts = extensionPoint<SetupPart>("setup");

/** What the modules' setup pages chose, for finishing setup or a self-hosted owner's sign-up. */
export function finishInputOf(parts: readonly SetupPart[]): Record<string, unknown> {
  return inputOf(parts, ({ finishInput }) => finishInput());
}

/** What a fresh company sends: the modules' defaults, whose pages never come up. */
export function freshFinishInputOf(parts: readonly SetupPart[]): Record<string, unknown> {
  return inputOf(parts, ({ freshFinishInput }) => freshFinishInput?.());
}

function inputOf(
  parts: readonly SetupPart[],
  fromPart: (part: SetupPart) => Record<string, unknown> | undefined,
): Record<string, unknown> {
  return Object.fromEntries(parts.flatMap((part) => Object.entries(fromPart(part) ?? {})));
}
