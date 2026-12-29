import type { Mode, SetupStep } from "@/__generated__/graphql";

/** Whether the profile menu offers the password dialog, and which mode it opens in. */
export function passwordMenuItem({
  mode,
  setupStep,
  actingAs,
  demoExpiresAt,
  hasPassword,
}: {
  mode: Mode;
  setupStep: SetupStep;
  actingAs: boolean;
  demoExpiresAt: string | null;
  hasPassword: boolean;
}): "set" | "change" | null {
  if (mode === "SANDBOX" || setupStep !== "DONE" || actingAs || demoExpiresAt !== null) {
    return null;
  }
  return hasPassword ? "change" : "set";
}
