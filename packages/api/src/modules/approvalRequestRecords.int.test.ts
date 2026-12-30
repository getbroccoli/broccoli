import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished } from "vitest";
import type { Approvals } from "@getbroccoli/sdk/approvals";
import type { Orm } from "@getbroccoli/sdk/db";
import { SDK_VERSION } from "@getbroccoli/sdk/module";
import type { Tasks } from "@getbroccoli/sdk/tasks";

import {
  ADMIN,
  approvalParticipants,
  approvalRequest,
  contractDocument,
  createBeforeCommitBus,
  createEventBus,
  createJobRunner,
  createLogger,
  documentService,
  expect,
  signedIn,
  test,
  TEST_SECRET_BOX,
  transactor,
} from "#test/support";

import { createModules, type OptionalModule } from "./index";

test("a module's approval request takes a document as an item", async ({
  databaseUrl,
  orm,
  seed,
}) => {
  const { sam, mia } = await approvalParticipants(orm, seed);
  const holder = signedIn(orm, { employeeId: mia.id, profiles: ["EMPLOYEE", "ADMIN"] });
  const document = await documentService(orm).add(ADMIN, contractDocument(sam.id));
  const { approvals, tasks, transact } = await composedModule(databaseUrl, orm);
  const request = {
    ...approvalRequest(sam.id),
    items: [{ record: { recordType: "document", recordId: document.id } }],
  };

  await transact((tx) => approvals.trusted(tx).requestApproval(request));

  const open = await tasks.listMyOpenTasksOnRecords(holder, "employee", [sam.id]);
  expect(open.get(sam.id)).toMatchObject([{ resultForm: { kind: "items" } }]);
});

/** The approvals and tasks every module gets from the real composition, in its transactions. */
async function composedModule(databaseUrl: string, orm: Orm) {
  const dataDir = await mkdtemp(join(tmpdir(), "broccoli-approval-records-"));
  onTestFinished(() => rm(dataDir, { recursive: true, force: true }));
  const logger = createLogger("silent");
  const handlers = () =>
    build.manifests.flatMap(({ eventsBeforeCommit }) =>
      eventsBeforeCommit ? [eventsBeforeCommit] : [],
    );
  const transact = transactor(orm, createEventBus(logger), createBeforeCommitBus(handlers));
  let given: { approvals: Approvals; tasks: Tasks } | undefined;
  const capturing: OptionalModule = {
    definition: {
      id: "acme.claims",
      version: "0.1.0",
      sdkRange: SDK_VERSION,
      dependsOn: [],
      create: ({ approvals, tasks }) => {
        given = { approvals, tasks };
        return { name: "Claims" };
      },
    },
  };
  const build = createModules(
    {
      dataDir,
      orm,
      transact,
      logger,
      secretBox: TEST_SECRET_BOX,
      jobs: createJobRunner(databaseUrl, logger).queue,
    },
    {
      deployment: { mode: "self_hosted" },
      release: "1.0",
      modules: [capturing],
      brandLookupUrl: null,
      slack: null,
      broccoliAiUrl: null,
      openRouter: { url: "https://example.com", key: null },
      resendApiUrl: "https://example.com",
      googleRoutesUrl: "https://example.com",
      ecbHistoryUrl: null,
    },
  );
  return { ...given!, transact };
}
