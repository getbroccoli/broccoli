import { readFileSync } from "node:fs";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { ProfileDefinitions } from "@getbroccoli/sdk/security";

import type { Mode } from "../../core/env";
import type {
  AiSettingsService,
  DrivingDistanceService,
  MailSettingsService,
  PasswordResetEmailService,
} from "../../core/instance";
import type { ExchangeRatesService } from "../../core/exchangeRates";
import type { ReceiptReadService } from "../../core/records";
import { createSystemService, type SystemServiceDependencies } from "./app";
import { createResolvers } from "./graphql";
import type { BuiltInModuleManifest } from "../../core/moduleManifest";

// Public values.
export { createSystemService } from "./app";
export { readSetupView } from "./graphql";

/** What the system module works with. */
export interface SystemDependencies
  extends Pick<ModuleDependencies, "orm">, SystemServiceDependencies {
  mode: Mode;
  /** The sandbox this instance is, in sandbox mode; null otherwise. */
  sandbox: { name: string; release: string } | null;
  aiSettings: AiSettingsService;
  /** Its job reads queued receipts. */
  receiptReads: Pick<ReceiptReadService, "jobs">;
  /** Its jobs store the European Central Bank's daily rates. */
  exchangeRates: Pick<ExchangeRatesService, "jobs">;
  mailSettings: MailSettingsService;
  drivingDistances: DrivingDistanceService;
  /** The build's profiles, whose Owner operations hold every core and module one. */
  profiles: ProfileDefinitions;
  /** Its job sends the email of a password reset. */
  passwordResetEmail: Pick<PasswordResetEmailService, "jobs">;
}

/** Platform-level API fields that belong to no business module: setup, the user, AI, mail and Google Maps. */
export function systemModule(dependencies: SystemDependencies): BuiltInModuleManifest {
  return {
    name: "system",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    resolvers: createResolvers(dependencies, createSystemService(dependencies)),
    jobs: {
      ...dependencies.passwordResetEmail.jobs,
      ...dependencies.receiptReads.jobs,
      ...dependencies.exchangeRates.jobs,
    },
  };
}
