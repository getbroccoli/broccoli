import { PERMISSION_PROFILES, type ProfileDefinitions } from "@getbroccoli/sdk/security";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { onTestFinished } from "vitest";
import type { Logger } from "@getbroccoli/sdk";
import { parseCalendarDate } from "@getbroccoli/sdk/dates";
import type { Orm } from "@getbroccoli/sdk/db";
import type { JobQueue, JobName, Jobs } from "@getbroccoli/sdk/jobs";
import type { SecretBox } from "@getbroccoli/sdk/module";
import type { Decisions } from "@getbroccoli/sdk/ai";

import type { Mode } from "../../src/core/env";
import {
  type AiSettingsService,
  createAiSettingsService,
  createMailSettingsService,
  createPasswordResetEmailService,
  type MailSettingsService,
  type OriginalFileReader,
} from "../../src/core/instance";
import { createLogger } from "../../src/core/logger";
import { createListViewService } from "../../src/core/listViews";
import { type BrandLookup } from "../../src/integrations/brandLookup";
import type { SlackApi, SlackAuthorization } from "../../src/integrations/slack";
import { createCompanyService } from "../../src/modules/company";
import { createEmployeeInviteService } from "../../src/modules/employees";
import { createImportServices } from "../../src/modules/imports";
import { createExternalAgentServices } from "../../src/modules/externalAgents";
import { createSlackConnectionService } from "../../src/modules/slack";
import { fakeMail } from "./fakeMail";
import { TEST_SECRET_BOX } from "./testSecretBox";
import type { ModuleTestParts } from "./moduleTestParts";
import { demoFillService } from "./demoFillService";
import { testTransactor } from "./testTransactor";
import { clearWorkspace } from "./clearWorkspace";

/**
 * The company service on `orm` with test defaults: no brand is found and logs are
 * silent. A test passes only the dependency it is about.
 */
export function companyService(
  orm: Parameters<typeof createCompanyService>[0]["orm"],
  {
    brandLookup = () => Promise.resolve(null),
    logger = createLogger("silent"),
  }: { brandLookup?: BrandLookup; logger?: Logger } = {},
) {
  return createCompanyService({ orm, transact: testTransactor(orm), logger, brandLookup });
}

export { taskFieldsService, taskService } from "./taskService";
export { employeeServices, type EmployeeServices } from "./employeeServices";

export function aiSettings(
  orm: Orm,
  {
    mode = "self_hosted",
    url = "http://127.0.0.1:9",
    environmentKey = null,
    secretBox = TEST_SECRET_BOX,
  }: {
    mode?: Mode;
    url?: string;
    environmentKey?: string | null;
    secretBox?: SecretBox;
  } = {},
): AiSettingsService {
  const dataDir = mkdtempSync(join(tmpdir(), "broccoli-data-"));
  onTestFinished(() => rm(dataDir, { recursive: true, force: true }));
  return createAiSettingsService({
    orm,
    transact: testTransactor(orm),
    secretBox,
    dataDir,
    deployment:
      mode === "managed"
        ? {
            mode,
            instanceId: "test-instance",
            accountsOrigin: "https://accounts.example.com",
            mailRelayUrl: "http://127.0.0.1:9",
          }
        : mode === "sandbox"
          ? {
              mode,
              sandboxId: "test-sandbox",
              runId: "test-run",
              readoutToken: "test-readout",
              name: "Test sandbox",
              release: "1.0",
              slot: "AGENT",
            }
          : { mode },
    broccoliAiUrl: mode === "sandbox" ? null : url,
    openRouter: { url, key: environmentKey },
  });
}

export function mailSettings(
  orm: Orm,
  {
    mode = "self_hosted",
    publicUrl,
    mailRelayUrl = "http://127.0.0.1:9",
    mail = fakeMail(),
  }: {
    mode?: Exclude<Mode, "sandbox">;
    publicUrl?: string;
    mailRelayUrl?: string;
    mail?: Parameters<typeof createMailSettingsService>[0]["mail"];
  } = {},
): MailSettingsService {
  return createMailSettingsService({
    orm,
    transact: testTransactor(orm),
    secretBox: TEST_SECRET_BOX,
    deployment:
      mode === "managed"
        ? {
            mode,
            instanceId: "test-instance",
            accountsOrigin: "https://accounts.example.com",
            mailRelayUrl,
          }
        : { mode, publicUrl },
    logger: createLogger("silent"),
    resendApiUrl: "http://127.0.0.1:9",
    mail,
  });
}

export function passwordResetEmail(
  orm: Orm,
  options: NonNullable<Parameters<typeof mailSettings>[1]>,
) {
  const sentJobs: {
    name: "instance.sendPasswordResetEmail";
    payload: Jobs["instance.sendPasswordResetEmail"];
  }[] = [];
  const service = createPasswordResetEmailService({
    orm,
    transact: testTransactor(orm),
    secretBox: TEST_SECRET_BOX,
    mailSettings: mailSettings(orm, options),
    logger: createLogger("silent"),
    jobs: {
      send: (_tx, name, payload) => {
        assert.equal(name, "instance.sendPasswordResetEmail");
        assert("userId" in payload && "encryptedToken" in payload);
        sentJobs.push({ name: "instance.sendPasswordResetEmail", payload });
        return Promise.resolve();
      },
    },
  });
  return { ...service, sentJobs };
}

export function employeeInviteService(
  orm: Orm,
  options: NonNullable<Parameters<typeof mailSettings>[1]> & { profiles?: ProfileDefinitions } = {},
) {
  const sentJobs: { name: "employees.sendInvite"; payload: Jobs["employees.sendInvite"] }[] = [];
  const service = createEmployeeInviteService({
    orm,
    transact: testTransactor(orm),
    secretBox: TEST_SECRET_BOX,
    mailSettings: mailSettings(orm, options),
    readCompany: companyService(orm).readStoredCompany,
    profiles: options.profiles ?? PERMISSION_PROFILES,
    logger: createLogger("silent"),
    jobs: {
      send: (_tx, name, payload) => {
        assert.equal(name, "employees.sendInvite");
        assert("inviteId" in payload && "encryptedToken" in payload);
        sentJobs.push({ name: "employees.sendInvite", payload });
        return Promise.resolve();
      },
    },
  });
  return { ...service, sentJobs };
}

export function importServices(
  orm: Parameters<typeof createImportServices>[0]["orm"],
  {
    slackApi = {},
    decisions = { decide: () => Promise.reject(new Error("Unexpected model request")) },
    originalFileReader = {
      readOriginalFile: () => Promise.reject(new Error("Unexpected model request")),
    },
    jobs,
    clock = () => new Date(),
    demoParts = [],
    prepareDemoFill: prepareFill = () =>
      demoFillService(orm, { demoParts }).prepareDemoFill(DEMO_TODAY),
    invites = employeeInviteService(orm),
    transact = testTransactor(orm),
    setupParts = [],
    clearWorkspace: clear = clearWorkspace(orm),
  }: {
    slackApi?: Partial<SlackApi>;
    decisions?: Decisions;
    originalFileReader?: Pick<OriginalFileReader, "readOriginalFile">;
    jobs?: JobQueue;
    clock?: () => Date;
    prepareDemoFill?: Parameters<typeof createImportServices>[0]["prepareDemoFill"];
    invites?: Parameters<typeof createImportServices>[0]["invites"];
  } & ModuleTestParts = {},
) {
  const sentJobs: { name: JobName; payload: Jobs[JobName] }[] = [];
  const services = createImportServices({
    orm,
    transact,
    logger: createLogger("silent"),
    decisions,
    originalFileReader: { ...aiSettings(orm).originalFileReader, ...originalFileReader },
    prepareDemoFill: prepareFill,
    invites,
    setupParts,
    clearWorkspace: clear,
    jobs: jobs ?? {
      send: (_tx, name, payload) => {
        sentJobs.push({ name, payload });
        return Promise.resolve();
      },
    },
    slack: slackServices(orm, { slackApi, clock }),
  });
  return { ...services, sentJobs };
}

export function slackServices(
  orm: Parameters<typeof createSlackConnectionService>[0]["orm"],
  {
    mode = "self_hosted",
    secretBox = TEST_SECRET_BOX,
    slackAuthorization = {},
    slackApi = {},
    clock = () => new Date(),
  }: {
    mode?: Mode;
    slackAuthorization?: Partial<SlackAuthorization>;
    slackApi?: Partial<SlackApi>;
    secretBox?: SecretBox;
    clock?: () => Date;
  } = {},
) {
  const logger = createLogger("silent");
  return createSlackConnectionService({
    mode,
    orm,
    transact: testTransactor(orm),
    logger,
    secretBox,
    clock,
    slackAuthorization: {
      authorizeUrl: ({ returnTo, state, codeChallenge }) => {
        const url = new URL("https://example.com/slack/authorize");
        url.search = new URLSearchParams({
          return_to: returnTo,
          state,
          code_challenge: codeChallenge,
        }).toString();
        return url;
      },
      exchange: () => {
        throw new Error("Unexpected Slack exchange");
      },
      ...slackAuthorization,
    },
    slackApi: {
      listMembers: () => {
        throw new Error("Unexpected Slack read");
      },
      readGrant: () => {
        throw new Error("Unexpected Slack token check");
      },
      readPhoto: () => {
        throw new Error("Unexpected Slack photo download");
      },
      ...slackApi,
    },
  });
}

export function externalAgentServices(
  orm: Parameters<typeof createExternalAgentServices>[0]["orm"],
  { clock = () => new Date("2026-10-20T12:00:00Z") }: { clock?: () => Date } = {},
) {
  const imports = importServices(orm);
  const services = createExternalAgentServices({
    orm,
    transact: testTransactor(orm),
    imports,
    clock,
  });
  return { ...services, sentJobs: imports.sentJobs };
}

const DEMO_TODAY = parseCalendarDate("2026-10-13")!;

export function listViewService(orm: Orm) {
  return createListViewService({ orm, logger: createLogger("silent") });
}
