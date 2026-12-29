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

    for (const [index, expectedTitle] of expected.entries()) {
      const page = await listRecords(
        SYSTEM,
        { first: 1, order: { field: "at", direction }, ...(after ? { after } : {}) },
        source,
      );
      const pageTitles = page.edges.map(({ node }) => node.title);
      titles.push(...pageTitles);
      pagesHaveNext.push(page.pageInfo.hasNextPage);
      expect(pageTitles).toEqual([expectedTitle]);
      expect(page.pageInfo.hasNextPage).toBe(index < expected.length - 1);
      if (page.pageInfo.hasNextPage) {
        expect(page.pageInfo.endCursor).toEqual(expect.any(String));
        after = page.pageInfo.endCursor ?? undefined;
      }
    }

    expect(titles).toEqual(expected);
    expect(new Set(titles).size).toBe(expected.length);
    expect(pagesHaveNext).toEqual([true, true, true, true, true, false]);
  },
);

test.for(["ASC", "DESC"] as const)(
  "orders sub-millisecond date-time rows %s",
  async (direction, { orm }) => {
    const source = await momentsSource(orm);
    await orm.execute(sql`
      insert into test_moments (name, at) values
        ('A', '2026-12-02 12:00:00.123456+00'),
        ('B', '2026-12-02 12:00:00.123457+00')
    `);
    const expected = direction === "ASC" ? ["A", "B"] : ["B", "A"];
    const ids: string[] = [];
    const pagesHaveNext: boolean[] = [];
    let after: string | undefined;

    for (const [index, expectedTitle] of expected.entries()) {
      const page = await listRecords(
        SYSTEM,
        { first: 1, order: { field: "at", direction }, ...(after ? { after } : {}) },
        source,
      );
      const pageTitles = page.edges.map(({ node }) => node.title);
      ids.push(...page.edges.map(({ node }) => node.id));
      pagesHaveNext.push(page.pageInfo.hasNextPage);
      expect(pageTitles).toEqual([expectedTitle]);
      expect(page.pageInfo.hasNextPage).toBe(index < expected.length - 1);
      if (page.pageInfo.hasNextPage) after = page.pageInfo.endCursor ?? undefined;
    }

    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    expect(pagesHaveNext).toEqual([true, false]);
  },
);

test.for(["ASC", "DESC"] as const)(
  "orders text-backed date-time rows %s",
  async (direction, { orm }) => {
    const source = await textMomentsSource(orm);
    await orm.insert(textMoments).values([
      { name: "Whole", at: "2026-12-02T12:00:00Z" },
      { name: "Milli", at: "2026-12-02T12:00:00.001Z" },
      { name: "Empty", at: null },
    ]);
    const expected =
      direction === "ASC" ? ["Whole", "Milli", "Empty"] : ["Milli", "Whole", "Empty"];
    const titles: string[] = [];
    const pagesHaveNext: boolean[] = [];
    let after: string | undefined;

    for (const [index, expectedTitle] of expected.entries()) {
      const page = await listRecords(
        SYSTEM,
        { first: 1, order: { field: "at", direction }, ...(after ? { after } : {}) },
        source,
      );
      const pageTitles = page.edges.map(({ node }) => node.title);
      titles.push(...pageTitles);
      pagesHaveNext.push(page.pageInfo.hasNextPage);
      expect(pageTitles).toEqual([expectedTitle]);
      expect(page.pageInfo.hasNextPage).toBe(index < expected.length - 1);
      if (page.pageInfo.hasNextPage) after = page.pageInfo.endCursor ?? undefined;
    }

    expect(titles).toEqual(expected);
    expect(new Set(titles).size).toBe(expected.length);
    expect(pagesHaveNext).toEqual([true, true, false]);
  },
);

test.for(["ASC", "DESC"] as const)(
  "sorts text-backed date-time rows %s past malformed stored text",
  async (direction, { orm }) => {
    const source = await textMomentsSource(orm);
    await orm.insert(textMoments).values([
      { name: "Whole", at: "2026-12-02T12:00:00Z" },
      { name: "Milli", at: "2026-12-02T12:00:00.001Z" },
      { name: "Bad", at: "TBD" },
      { name: "Empty", at: null },
    ]);
    const expected =
      direction === "ASC" ? ["Whole", "Milli", "Bad", "Empty"] : ["Milli", "Whole", "Bad", "Empty"];
    const titles: string[] = [];
    const pagesHaveNext: boolean[] = [];
    let after: string | undefined;

    for (const [index, expectedTitle] of expected.entries()) {
      const page = await listRecords(
        SYSTEM,
        { first: 1, order: { field: "at", direction }, ...(after ? { after } : {}) },
        source,
      );
      const pageTitles = page.edges.map(({ node }) => node.title);
      titles.push(...pageTitles);
      pagesHaveNext.push(page.pageInfo.hasNextPage);
      expect(pageTitles).toEqual([expectedTitle]);
      expect(page.pageInfo.hasNextPage).toBe(index < expected.length - 1);
      if (expectedTitle === "Bad") {
        expect(page.edges[0]?.node.values.at).toBe("TBD");
      }
      if (page.pageInfo.hasNextPage) after = page.pageInfo.endCursor ?? undefined;
    }

    expect(titles).toEqual(expected);
    expect(new Set(titles).size).toBe(expected.length);
    expect(pagesHaveNext).toEqual([true, true, true, false]);
  },
);

test.for(["ASC", "DESC"] as const)(
  "sorts and pages text-backed date-time rows %s past infinity text",
  async (direction, { orm }) => {
    const source = await textMomentsSource(orm);
    await orm.insert(textMoments).values([
      { name: "Whole", at: "2026-12-02T12:00:00Z" },
      { name: "Milli", at: "2026-12-02T12:00:00.001Z" },
      { name: "Infinity", at: "infinity" },
      { name: "Negative Infinity", at: "-infinity" },
      { name: "Bad", at: "TBD" },
      { name: "Empty", at: null },
    ]);
    const storedAt: Record<string, string | null> = {
      Whole: "2026-12-02T12:00:00Z",
      Milli: "2026-12-02T12:00:00.001Z",
      Infinity: "infinity",
      "Negative Infinity": "-infinity",
      Bad: "TBD",
      Empty: null,
    };
    const expected =
      direction === "ASC"
        ? ["Whole", "Milli", "Bad", "Empty", "Infinity", "Negative Infinity"]
        : ["Milli", "Whole", "Bad", "Empty", "Infinity", "Negative Infinity"];
    const titles: string[] = [];
    const pagesHaveNext: boolean[] = [];
    let after: string | undefined;

    for (const [index, expectedTitle] of expected.entries()) {
      const page = await listRecords(
        SYSTEM,
        { first: 1, order: { field: "at", direction }, ...(after ? { after } : {}) },
        source,
      );
      const pageTitles = page.edges.map(({ node }) => node.title);
      titles.push(...pageTitles);
      pagesHaveNext.push(page.pageInfo.hasNextPage);
      expect(pageTitles).toEqual([expectedTitle]);
      expect(page.pageInfo.hasNextPage).toBe(index < expected.length - 1);
      expect(page.edges[0]?.node.values.at).toBe(storedAt[expectedTitle]);
      if (page.pageInfo.hasNextPage) after = page.pageInfo.endCursor ?? undefined;
    }

    expect(titles).toEqual(expected);
    expect(new Set(titles).size).toBe(expected.length);
    expect(pagesHaveNext).toEqual([true, true, true, true, true, false]);
  },
);

test.for(["ASC", "DESC"] as const)(
  "orders date-time rows %s across the year 10000 boundary",
  async (direction, { orm }) => {
    const source = await textMomentsSource(orm);
    await orm.insert(textMoments).values([
      { name: "Before", at: "9999-12-31T23:59:59.999999Z" },
      { name: "After", at: "10000-01-01T00:00:00Z" },
    ]);
    const expected = direction === "ASC" ? ["Before", "After"] : ["After", "Before"];
    const titles: string[] = [];
    const pagesHaveNext: boolean[] = [];
    let after: string | undefined;

    for (const [index, expectedTitle] of expected.entries()) {
      const page = await listRecords(
        SYSTEM,
        { first: 1, order: { field: "at", direction }, ...(after ? { after } : {}) },
        source,
      );
      const pageTitles = page.edges.map(({ node }) => node.title);
      titles.push(...pageTitles);
      pagesHaveNext.push(page.pageInfo.hasNextPage);
      expect(pageTitles).toEqual([expectedTitle]);
      expect(page.pageInfo.hasNextPage).toBe(index < expected.length - 1);
      if (page.pageInfo.hasNextPage) after = page.pageInfo.endCursor ?? undefined;
    }

    expect(titles).toEqual(expected);
    expect(pagesHaveNext).toEqual([true, false]);
  },
);

test.for(["not-a-number", "253402300800.1234567", "1e3", "+253402300800.000000", "253402300800."])(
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

const textMoments = pgTable("test_text_moments", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  name: text("name").notNull(),
  at: text("at"),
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

async function textMomentsSource(orm: Orm) {
  await orm.execute(sql`
    create table test_text_moments (id uuid primary key default uuidv7(), name text not null, at text)
  `);
  return {
    db: orm,
    table: textMoments,
    id: textMoments.id,
    title: textMoments.name,
    scope: { object: "acme.example.asset" },
    fields,
    columns: { name: textMoments.name, at: textMoments.at },
    toRecord: ({ id, name, at }) => ({
      id,
      title: name,
      values: { name, at },
    }),
  } satisfies RecordListSource<typeof textMoments>;
}
