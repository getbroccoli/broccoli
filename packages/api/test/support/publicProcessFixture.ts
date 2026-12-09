import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type {
  ManualProcessDeclaration,
  ManualTrigger,
  ProcessActionRegistration,
} from "@getbroccoli/sdk/processes";
import { PAGE_CATALOG_VERSION } from "@getbroccoli/web-sdk/pages";
import { z } from "zod";

import {
  checkManualProcesses,
  createManualProcessService,
  publicProcessRouter,
} from "../../src/core/processes";
import { createLogger } from "../../src/core/logger";
import { createPeopleAdapter } from "../../src/modules/employees";
import { employeesHandle } from "./employeesHandle";
import { EXAMPLE_RECORD, READABLE_EXAMPLE_REGISTRATION } from "./exampleRecord";
import { recordsHandle } from "./recordsHandle";
import { companyService, taskService } from "./services";
import { SYSTEM } from "./testSecurityContext";
import { testTransactor } from "./testTransactor";

export const requestValues = { name: "Jo", email: "jo@example.com", details: "Service please" };

/** A public form whose Send result writes one history line in the action's transaction. */
export function publicProcessFixture(
  orm: Orm,
  {
    beforeFrame,
    limits = publicLimits,
    transact = testTransactor(orm),
  }: { beforeFrame?: () => Promise<void>; limits?: typeof publicLimits; transact?: Transact } = {},
) {
  const logger = createLogger("silent");
  const company = companyService(orm);
  const actions = { "test.save": saveName(orm), "test.create": createExample };
  let recordReads = 0;
  const processes = checkManualProcesses(
    [
      {
        id: "example",
        dependsOn: [],
        pages: [requestPage, thanksPage],
        processes: [
          declaration("request", {
            kind: "manual",
            visibility: ["public"],
            embedFrom: ["https://acme.example", "https://forms.acme.example"],
            publicLimits: limits,
          }),
          declaration("shared", {
            kind: "manual",
            visibility: ["in_app", "public"],
            publicLimits: limits,
          }),
          declaration("internal", { kind: "manual", visibility: ["in_app"] }),
          followUp,
        ],
      },
    ],
    actions,
  );
  const manualProcesses = createManualProcessService({
    orm,
    processes,
    actions,
    logger,
    employees: employeesHandle(orm),
    people: createPeopleAdapter({ employees: employeesHandle(orm) }),
    tasks: taskService(orm, { transact }),
    triggeringEvents: {},
    transact,
    recordTypes: () => ({
      example: {
        ...READABLE_EXAMPLE_REGISTRATION,
        readableIds: (_ctx, ids) => {
          recordReads++;
          return Promise.resolve(new Set(ids));
        },
      },
    }),
  });
  return {
    manualProcesses,
    recordReads: () => recordReads,
    company,
    router: (mode: "managed" | "self_hosted") =>
      publicProcessRouter({
        manualProcesses,
        processes,
        logger,
        mode,
        company: {
          frame: async () => {
            await beforeFrame?.();
            return company.readStoredCompany(SYSTEM);
          },
          readLogo: (fileId: string) => company.readLogo(SYSTEM, fileId),
        },
      }),
  };
}

function saveName(orm: Orm): ProcessActionRegistration<{ name: string }> {
  return {
    params: z.object({ name: z.string() }),
    run: async (system, tx, { author, cause, params }) => {
      system.requireSystem();
      await recordsHandle(orm)
        .trusted(tx)
        .appendHistory(author, {
          recordType: "example",
          operation: "UPDATED",
          cause,
          records: [
            {
              recordId: EXAMPLE_RECORD.recordId,
              changes: [{ field: "title", oldValue: null, newValue: params.name }],
            },
          ],
        });
    },
  };
}

function declaration(key: string, trigger: ManualTrigger): ManualProcessDeclaration {
  return {
    key,
    trigger: { ...trigger, menu: { label: key, position: 1 } },
    steps: [
      requestStep,
      {
        key: "save",
        kind: "action",
        after: [{ step: "request", when: { result: "send" } }],
        action: { name: "test.save", params: { name: { $step: "request.values.name" } } },
      },
    ],
  };
}

const publicLimits = { requestsPerAddressPerMinute: 2, requestsPerProcessPerMinute: 3 };

const requestStep = {
  key: "request",
  kind: "page",
  page: "request",
  results: ["send"],
  values: { name: "/request/name", email: "/request/email", details: "/request/details" },
} as const;

const createExample: ProcessActionRegistration<{ name: string }> = {
  creates: "example",
  params: z.object({ name: z.string() }),
  run: () => Promise.resolve({ createdRecord: { recordType: "example", recordId: "example-2" } }),
};

const followUp: ManualProcessDeclaration = {
  key: "follow-up",
  trigger: { kind: "manual", visibility: ["public"], publicLimits },
  steps: [
    requestStep,
    {
      key: "create",
      kind: "action",
      after: [{ step: "request", when: { result: "send" } }],
      action: { name: "test.create", params: { name: { $step: "request.values.name" } } },
    },
    { key: "thanks", kind: "page", page: "thanks", after: ["create"], results: ["done"] },
  ],
};

const thanksPage = {
  id: "thanks",
  title: "Thanks",
  catalog: PAGE_CATALOG_VERSION,
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "Thanks" }, children: ["message", "done"] },
      message: { type: "Text", props: { text: "We received your request." } },
      done: {
        type: "Button",
        props: { label: "Done" },
        on: { press: { action: "result", params: { code: "done" } } },
      },
    },
  },
};

const requestPage = {
  id: "request",
  title: "Request",
  catalog: PAGE_CATALOG_VERSION,
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "Request" }, children: ["form", "send"] },
      form: {
        type: "InputForm",
        props: {
          state: { $bindState: "/request" },
          inputs: [
            { name: "name", label: "Name", kind: "text", required: true },
            { name: "email", label: "Email", kind: "email", required: true },
            { name: "details", label: "Details", kind: "long_text", required: true },
          ],
        },
      },
      send: {
        type: "Button",
        props: { label: "Send" },
        on: { press: { action: "result", params: { code: "send" } } },
      },
    },
  },
};
