import type { ModuleDependencies } from "@getbroccoli/sdk/module";

import type { Deployment } from "../core/env";
import { createMailSettingsService, createPasswordResetEmailService } from "../core/instance";
import { captureMailFor } from "../core/sandboxes";

/** How the instance sends email, and its password-reset email; a sandbox captures every email. */
export function createInstanceMail(
  core: ModuleDependencies,
  { deployment, resendApiUrl }: { deployment: Deployment; resendApiUrl: string },
) {
  const mailSettings = createMailSettingsService({
    ...core,
    deployment,
    resendApiUrl,
    // Only a sandbox has its own store for the mail its jobs send.
    captureMail: deployment.mode === "sandbox" ? captureMailFor(core, deployment) : undefined,
  });
  return {
    mailSettings,
    passwordResetEmail: createPasswordResetEmailService({
      ...core,
      mailSettings,
      anyUser: deployment.mode === "sandbox",
    }),
  };
}
