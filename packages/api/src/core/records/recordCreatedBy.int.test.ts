import { readFileSync } from "node:fs";
import { ApolloServer } from "@apollo/server";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { GraphqlContext } from "@getbroccoli/sdk/graphql";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { assert, onTestFinished } from "vitest";

import {
  companyService,
  createGraphqlContext,
  createLogger,
  employeeRepository,
  EXAMPLE_RECORD,
  expect,
  recordAttachmentService,
  recordHistory,
  recordsHandle,
  signedIn,
  test,
} from "#test/support";

import {
  createRecordCloneService,
  createRecordHistoryReaderService,
  createRecordPortService,
} from ".";
import {
  createCommitFieldSave,
  createRecordColourService,
  createRecordFieldSaveOfManyService,
} from "./app";
import { createResolvers } from "./graphql";

test("names the signed-in user who created the record row", async ({ orm, seed, transact }) => {
  const creator = await seed.owner({ name: "Ada Byrne" });
  await recordCreation(creator, transact);

  const result = await readRecordCreator(orm, transact, creator);

  expect(result).toEqual({
    data: {
      recordsByIds: [
        {
          id: row.id,
          createdBy: { kind: "SIGNED_IN_USER", userId: creator.user!.userId, name: "Ada Byrne" },
        },
      ],
    },
  });
});

test("omits the creator from a row whose history the viewer may not read", async ({
  orm,
  seed,
  transact,
}) => {
  const creator = await seed.owner();
  await recordCreation(creator, transact);
  const viewer = signedIn(orm, {
    employeeId: null,
    grants: [{ key: "employee.read.all", object: "employee", actions: ["read"], scope: "all" }],
  });

  const result = await readRecordCreator(orm, transact, viewer);

  expect(result).toEqual({ data: { recordsByIds: [{ id: row.id, createdBy: null }] } });
});

test("returns a null creator for a record row without a creation line", async ({
  orm,
  seed,
  transact,
}) => {
  const owner = await seed.owner();

  const result = await readRecordCreator(orm, transact, owner);

  expect(result).toEqual({ data: { recordsByIds: [{ id: row.id, createdBy: null }] } });
});

const row = { id: EXAMPLE_RECORD.recordId, title: "First", values: { title: "First" } };

const registry = {
  example: {
    graphqlType: "RecordRow",
    canonicalId: (id) => id,
    loadRecords: (ids) => Promise.resolve(new Map(ids.includes(row.id) ? [[row.id, row]] : [])),
    readableIds: (ctx, ids) =>
      Promise.resolve(new Set(ctx.user?.isOwner && ids.includes(row.id) ? [row.id] : [])),
    port: {
      object: "employee",
      label: "Example",
      labelPlural: "Examples",
      title: "title",
      fields: [{ name: "title", label: "Title", kind: "text" }],
      list: () => {
        throw new Error("Expected a read by id");
      },
      read: (_ctx, ids) => Promise.resolve(new Map(ids.includes(row.id) ? [[row.id, row]] : [])),
    },
  },
} satisfies RecordTypeRegistry;

function recordCreation(creator: SecurityContext, transact: Transact) {
  return transact((tx) =>
    recordHistory.append(creator, tx, {
      recordType: "example",
      operation: "CREATED",
      cause: { kind: "EDITED_DIRECTLY" },
      records: [EXAMPLE_RECORD],
    }),
  );
}

async function readRecordCreator(orm: Orm, transact: Transact, viewer: SecurityContext) {
  const logger = createLogger("silent");
  const records = recordsHandle(orm, registry);
  const commitFieldSave = createCommitFieldSave({
    registry,
    saveField: (ctx, tx, change) => records.saveField(ctx, tx, change),
    transact,
    logger,
  });
  const server = new ApolloServer<GraphqlContext>({
    typeDefs: readFileSync(new URL("../../../schema.gen.graphql", import.meta.url), "utf8"),
    resolvers: createResolvers(registry, {
      reader: createRecordHistoryReaderService(orm, registry),
      cloner: createRecordCloneService({ orm, transact, logger, registry }),
      port: createRecordPortService(registry),
      attachments: recordAttachmentService(orm, registry),
      colours: createRecordColourService({ orm, registry, transact, logger }),
      readEmployeesByUser: async (ids) => {
        const employees = await employeeRepository(orm).findByUserIds(ids);
        return new Map(
          employees.map((employee) => [
            employee.userId!,
            { employeeId: employee.id, name: `${employee.firstName} ${employee.lastName}` },
          ]),
        );
      },
      createRecord: (ctx, record) => transact((tx) => records.create(ctx, tx, record)),
      commitFieldSave,
      fieldSavesOfMany: createRecordFieldSaveOfManyService({
        commitFieldSave,
        port: createRecordPortService(registry),
        logger,
      }),
      companyCurrency: { read: (ctx) => companyService(orm).readCurrency(ctx) },
    }),
  });
  onTestFinished(() => server.stop());
  const result = await server.executeOperation(
    {
      query: `query Creator($id: ID!) {
        recordsByIds(recordType: "EXAMPLE", ids: [$id]) {
          id
          createdBy { kind userId name }
        }
      }`,
      variables: { id: row.id },
    },
    { contextValue: createGraphqlContext(viewer) },
  );
  assert(result.body.kind === "single");
  return result.body.singleResult;
}
