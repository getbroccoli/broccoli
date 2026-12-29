import { type Orm, pgTable, sql, text, uuid } from "@getbroccoli/sdk/db";
import { recordStorage, storedRecordType } from "@getbroccoli/sdk/records";
import type {
  FieldDescription,
  PortRecord,
  RecordCountArgs,
  RecordPort,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  createRecordPortService,
  EXAMPLE_REGISTRATION,
  expect,
  sharedExampleRegistration,
  signedIn,
  test,
} from "#test/support";

const recordType = "example";

test("excludes closed records before paging and counting only when requested", async ({ orm }) => {
  const service = await jobService(orm);
  const ctx = reader(orm);
  const search = { titleContains: "Job", first: 1 };

  const open = await service.listRecords(ctx, recordType, { ...search, openOnly: true });
  const all = await service.listRecords(ctx, recordType, search);

  expect(open.edges.map(({ node }) => node.title)).toEqual(["Job B"]);
  expect(await open.totalCount()).toBe(2);
  expect(all.edges.map(({ node }) => node.title)).toEqual(["Job A"]);
  expect(await all.totalCount()).toBe(3);
});

test("returns null without calling a port's missing count", async ({ orm }) => {
  const service = createRecordPortService(registryWith(basePort()));
  const ctx = reader(orm);

  const page = await service.listRecords(ctx, recordType, {});
  expect(await page.totalCount()).toBeNull();
});

test("loads the list total lazily once and memoizes it", async ({ orm }) => {
  const calls: { ctx: SecurityContext; args: RecordCountArgs }[] = [];
  const port: RecordPort = {
    ...basePort(),
    count: (ctx, args) => {
      calls.push({ ctx, args });
      return Promise.resolve(7);
    },
  };
  const service = createRecordPortService(registryWith(port));
  const ctx = reader(orm);

  const page = await service.listRecords(ctx, recordType, {
    filter: [{ field: "status", equalsJson: "planned" }],
    titleContains: "Example",
    search: "Example",
  });
  expect(calls).toEqual([]);

  const totals = await Promise.all([page.totalCount(), page.totalCount()]);

  expect(totals).toEqual([7, 7]);
  expect(await page.totalCount()).toBe(7);
  expect(calls).toHaveLength(1);
  expect(calls[0]!.ctx).toBe(ctx);
  expect(calls[0]!.args).toEqual({
    filter: [{ field: "status", equals: "planned" }],
    titleContains: "Example",
    search: "Example",
  });
});

test("refuses counting without a read grant", async ({ orm }) => {
  const calls: RecordCountArgs[] = [];
  const service = createRecordPortService(
    registryWith({
      ...basePort(),
      count: (_ctx, args) => {
        calls.push(args);
        return Promise.resolve(1);
      },
    }),
  );
  const noGrant = signedIn(orm, { employeeId: null, grants: [] });

  await expect(service.listRecords(noGrant, recordType, {})).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(calls).toEqual([]);
});

test("a narrowed read grant discovers and lists only the port with that property", async ({
  orm,
}) => {
  const port = { ...basePort(), object: "example" } as const;
  const service = createRecordPortService({
    example: { ...sharedExampleRegistration(new Map(), new Map()), port },
    other_example: { ...EXAMPLE_REGISTRATION, port },
  });
  const ctx = signedIn(orm, {
    employeeId: null,
    grants: [
      {
        key: "example.read.unshared",
        object: "example",
        actions: ["read"],
        scope: "all",
        onlyRecords: { shared: ["false"] },
      },
    ],
  });

  expect
    .soft((await service.listRecordTypes(ctx)).map(({ recordType }) => recordType))
    .toEqual(["example"]);
  expect((await service.listRecords(ctx, "example", {})).edges).toEqual([]);
  await expect(service.listRecords(ctx, "other_example", {})).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
});

test("refuses an invalid filter without calling the port's count", async ({ orm }) => {
  const calls: RecordCountArgs[] = [];
  const service = createRecordPortService(
    registryWith({
      ...basePort(),
      count: (_ctx, args) => {
        calls.push(args);
        return Promise.resolve(1);
      },
    }),
  );

  await expect(
    service.listRecords(reader(orm), recordType, {
      filter: [{ field: "title", equalsJson: "Example" }],
    }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "filter.title", code: "not_filterable" }],
  });
  expect(calls).toEqual([]);
});

const fields: FieldDescription[] = [
  { name: "title", label: "Title", kind: "text" },
  {
    name: "status",
    label: "Status",
    kind: "choice",
    filterable: true,
    options: [
      { id: "planned", label: "Planned" },
      { id: "done", label: "Done" },
    ],
  },
];

async function jobService(orm: Orm) {
  const jobs = pgTable("jobs", {
    id: uuid().primaryKey(),
    title: text().notNull(),
    status: text(),
  });
  await orm.execute(sql`create table jobs (id uuid primary key, title text not null, status text)`);
  await orm.insert(jobs).values([
    { id: "00000000-0000-4000-8000-000000000001", title: "Job A", status: "done" },
    { id: "00000000-0000-4000-8000-000000000002", title: "Job B", status: null },
    { id: "00000000-0000-4000-8000-000000000003", title: "Job C", status: "planned" },
    { id: "00000000-0000-4000-8000-000000000004", title: "Other", status: "planned" },
  ]);
  const example = storedRecordType(orm, {
    storage: recordStorage({
      table: jobs,
      id: jobs.id,
      columns: { title: jobs.title, status: jobs.status },
    }),
    permissions: { object: "example", editableFields: [] },
    port: {
      label: "Job",
      labelPlural: "Jobs",
      title: "title",
      fields,
      closedWhen: { field: "status", values: ["done"] },
    },
    count: true,
  });
  return createRecordPortService({ example });
}

function basePort(): RecordPort {
  return {
    label: "Example",
    labelPlural: "Examples",
    title: "title",
    fields,
    list: () =>
      Promise.resolve({
        edges: [],
        pageInfo: { hasNextPage: false, endCursor: null },
      } satisfies {
        edges: { cursor: string; node: PortRecord }[];
        pageInfo: { hasNextPage: boolean; endCursor: string | null };
      }),
    read: () => Promise.resolve(new Map()),
  };
}

function registryWith(port: RecordPort): RecordTypeRegistry {
  return { example: { ...EXAMPLE_REGISTRATION, port: { ...port, object: "example" } } };
}

function reader(orm: Orm) {
  return signedIn(orm, {
    employeeId: null,
    grants: [{ key: "example.read.all", object: "example", actions: ["read"], scope: "all" }],
  });
}
