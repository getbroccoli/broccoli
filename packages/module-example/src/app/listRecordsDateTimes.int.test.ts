import { pgTable, sql, text, timestamp, uuid, type Orm } from "@getbroccoli/sdk/db";
import {
  listRecords,
  type FieldDescription,
  type RecordListSource,
} from "@getbroccoli/sdk/records";

import { expect, SYSTEM, test } from "#test/support";

test.for(["ASC", "DESC"] as const)(
  "orders date-time rows %s with empty values last",
  async (direction, { orm }) => {
    const source = await momentsSource(orm);
    await orm.insert(moments).values([
      { name: "Late", at: new Date("2026-12-05T10:00:00.000Z") },
      { name: "Same B", at: new Date("2026-12-02T12:00:00.000Z") },
      { name: "Same A", at: new Date("2026-12-02T12:00:00.000Z") },
      { name: "Early", at: new Date("2026-12-01T09:30:00.000Z") },
      { name: "Empty B", at: null },
      { name: "Empty A", at: null },
    ]);
    const expected =
      direction === "ASC"
        ? ["Early", "Same A", "Same B", "Late", "Empty A", "Empty B"]
        : ["Late", "Same A", "Same B", "Early", "Empty A", "Empty B"];
    const titles: string[] = [];
    const pagesHaveNext: boolean[] = [];
    let after: string | undefined;

    for (;;) {
      const page = await listRecords(
        SYSTEM,
        { first: 2, order: { field: "at", direction }, ...(after ? { after } : {}) },
        source,
      );
      titles.push(...page.edges.map(({ node }) => node.title));
      pagesHaveNext.push(page.pageInfo.hasNextPage);
      if (!page.pageInfo.hasNextPage) break;
      expect(page.pageInfo.endCursor).toEqual(expect.any(String));
      after = page.pageInfo.endCursor ?? undefined;
    }

    expect(titles).toEqual(expected);
    expect(new Set(titles).size).toBe(expected.length);
    expect(pagesHaveNext).toEqual([true, true, false]);
  },
);

test.for(["not-an-instant", "2026-02-30T00:00:00.000Z"])(
  "refuses the invalid datetime cursor %j",
  async (value, { orm }) => {
    const source = await momentsSource(orm);
    const id = "00000000-0000-4000-8000-000000000001";
    const after = Buffer.from(JSON.stringify(["at", "ASC", false, value, "Early", id])).toString(
      "base64url",
    );

    await expect(async () =>
      listRecords(SYSTEM, { order: { field: "at", direction: "ASC" }, after }, source),
    ).rejects.toMatchObject({
      name: "ApplicationError",
      code: "INVALID_INPUT",
      fieldErrors: [{ field: "after", code: "invalid" }],
    });
  },
);

const fields: FieldDescription[] = [
  { name: "name", label: "Name", kind: "text" },
  { name: "at", label: "At", kind: "datetime", sortable: true },
];

const moments = pgTable("test_moments", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  name: text("name").notNull(),
  at: timestamp("at", { withTimezone: true }),
});

async function momentsSource(orm: Orm) {
  await orm.execute(sql`
    create table test_moments (id uuid primary key default uuidv7(), name text not null, at timestamp with time zone)
  `);
  return {
    db: orm,
    table: moments,
    id: moments.id,
    title: moments.name,
    scope: { object: "acme.example.asset" },
    fields,
    columns: { name: moments.name, at: moments.at },
    toRecord: ({ id, name, at }) => ({
      id,
      title: name,
      values: { name, at: at?.toISOString() ?? null },
    }),
  } satisfies RecordListSource<typeof moments>;
}
