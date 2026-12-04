import type { Orm } from "@broccoli/sdk/db";
import type {
  ManualProcessDeclaration,
  ManualTrigger,
  ProcessActionRegistration,
} from "@broccoli/sdk/processes";
import { PAGE_CATALOG_VERSION } from "@broccoli/web-sdk/pages";
import { z } from "zod";

import {
  checkManualProcesses,
  createManualProcessService,
  publicProcessRouter,
} from "../../src/core/processes";
import { createLogger } from "../../src/core/logger";
import { employeesHandle } from "./employeesHandle";
import { EXAMPLE_RECORD } from "./exampleRecord";
import { recordsHandle } from "./recordsHandle";
import { companyService } from "./services";
import { SYSTEM } from "./testSecurityContext";
import { testTransactor } from "./testTransactor";

export const requestValues = { name: "Jo", email: "jo@example.com", details: "Service please" };

/** A public form whose Send result writes one history line in the action's transaction. */
export function publicProcessFixture(orm: Orm) {
  const logger = createLogger("silent");
  const company = companyService(orm);
  const actions = { "test.save": saveName(orm) };
  const publicLimits = { requestsPerAddressPerMinute: 2, requestsPerProcessPerMinute: 3 };
  const processes = checkManualProcesses(
    [
      {
        id: "example",
        dependsOn: [],
        pages: [requestPage],
        processes: [
          declaration("request", {
            kind: "manual",
            visibility: ["public"],
            embedFrom: ["https://acme.example", "https://forms.acme.example"],
            publicLimits,
          }),
          declaration("shared", { kind: "manual", visibility: ["in_app", "public"], publicLimits }),
          declaration("internal", { kind: "manual", visibility: ["in_app"] }),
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
    transact: testTransactor(orm),
    recordTypes: () => ({}),
  });
  return {
    manualProcesses,
    company,
    router: (mode: "managed" | "self_hosted") =>
      publicProcessRouter({
        manualProcesses,
        processes,
        logger,
        mode,
        company: {
          frame: () => company.readStoredCompany(SYSTEM),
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
      {
        key: "request",
        kind: "page",
        page: "request",
        results: ["send"],
        values: { name: "/request/name", email: "/request/email", details: "/request/details" },
      },
      {
        key: "save",
        kind: "action",
        after: [{ step: "request", when: { result: "send" } }],
        action: { name: "test.save", params: { name: { $step: "request.values.name" } } },
      },
    ],
  };
}

const requestPage = {
  id: "request",
  title: "Request",
  catalog: PAGE_CATALOG_VERSION,
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "Request" }, children: ["form", "send"] },
      form: {
        type: "RecordForm",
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
