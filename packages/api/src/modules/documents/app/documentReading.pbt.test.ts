import fc from "fast-check";
import type { Orm } from "@getbroccoli/sdk/db";
import {
  PERMISSION_PROFILES,
  type Grant,
  type Scope,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import {
  actingAs,
  addDocuments,
  ADMIN,
  createRecordHistoryReaderService,
  documentRecordTypeFor,
  documentService,
  expect,
  signedIn,
  test,
  type TestSeed,
} from "#test/support";

/** Every employee document category key, in display order. */
const EMPLOYEE_DOCUMENT_CATEGORIES = [
  "contract",
  "right_to_work",
  "identity",
  "payslips",
  "fit_notes",
  "certificates",
  "performance_review",
  "disciplinary",
  "other",
];

// Each property reads every seeded document through every reading path, for generated document
// grants and a generated caller, and states a rule that must hold whatever the grants are. The
// reporting line is fixed: Ben manages Ana, Ana manages Dan, and Priya is unrelated.

test("invariant: without onlyRecords, no path returns a sensitive document", async ({
  orm,
  seed,
}) => {
  const world = await seedWorld(orm, seed);

  await fc.assert(
    fc.asyncProperty(fc.array(plainGrant, { maxLength: 4 }), caller, async (drafts, who) => {
      const paths = await readThroughEveryPath(orm, world, callerOf(orm, world, who, drafts));

      const returned = [...paths.listFor, ...paths.list, ...paths.download, ...paths.recordType];
      expect(returned.filter((id) => SENSITIVE.has(world.documents.get(id)!.category))).toEqual([]);
    }),
    { numRuns: NUM_RUNS },
  );
});

test("invariant: list, listFor, the download and the record type read the same documents", async ({
  orm,
  seed,
}) => {
  const world = await seedWorld(orm, seed);

  await fc.assert(
    fc.asyncProperty(grants, caller, async (drafts, who) => {
      const paths = await readThroughEveryPath(orm, world, callerOf(orm, world, who, drafts));

      expect(paths.list).toEqual(paths.listFor);
      expect(paths.download).toEqual(paths.listFor);
      expect(paths.recordType).toEqual(paths.listFor);
    }),
    { numRuns: NUM_RUNS },
  );
});

test("invariant: a sensitive document is readable only through a grant naming its category whose scope reaches its employee", async ({
  orm,
  seed,
}) => {
  const world = await seedWorld(orm, seed);

  await fc.assert(
    fc.asyncProperty(grants, caller, async (drafts, who) => {
      const readable = await readableIds(orm, world, callerOf(orm, world, who, drafts));

      for (const id of readable) {
        const { employee, category } = world.documents.get(id)!;
        if (!SENSITIVE.has(category)) continue;
        const named = drafts.some(
          ({ scope, onlyRecords }) =>
            Array.isArray(onlyRecords?.category) &&
            onlyRecords.category.includes(category) &&
            REACH[who.person][scope].includes(employee),
        );
        expect(named).toBe(true);
      }
    }),
    { numRuns: NUM_RUNS },
  );
});

test("invariant: adding a grant never removes a readable document, and removing a category from a grant never adds one", async ({
  orm,
  seed,
}) => {
  const world = await seedWorld(orm, seed);

  await fc.assert(
    fc.asyncProperty(grants, anyGrant, caller, async (drafts, extra, who) => {
      const narrowed = drafts.map((draft) =>
        Array.isArray(draft.onlyRecords?.category)
          ? { ...draft, onlyRecords: { category: draft.onlyRecords.category.slice(1) } }
          : draft,
      );

      const readable = await readableIds(orm, world, callerOf(orm, world, who, drafts));
      const withExtra = await readableIds(
        orm,
        world,
        callerOf(orm, world, who, [...drafts, extra]),
      );
      const withNarrowed = await readableIds(orm, world, callerOf(orm, world, who, narrowed));

      expect([...readable].filter((id) => !withExtra.has(id))).toEqual([]);
      expect([...withNarrowed].filter((id) => !readable.has(id))).toEqual([]);
    }),
    { numRuns: NUM_RUNS },
  );
});

test("invariant: a malformed onlyRecords changes no answer", async ({ orm, seed }) => {
  const world = await seedWorld(orm, seed);

  await fc.assert(
    fc.asyncProperty(grants, malformedGrant, caller, async (drafts, malformed, who) => {
      const without = await readThroughEveryPath(orm, world, callerOf(orm, world, who, drafts));
      const withMalformed = await readThroughEveryPath(
        orm,
        world,
        callerOf(orm, world, who, [...drafts, malformed]),
      );

      expect(withMalformed).toEqual(without);
    }),
    { numRuns: NUM_RUNS },
  );
});

test("invariant: paging to the end with any page size lists each document once, as one page of 100 does", async ({
  orm,
  seed,
}) => {
  const world = await seedWorld(orm, seed);

  await fc.assert(
    fc.asyncProperty(grants, caller, fc.integer({ min: 1, max: 5 }), async (drafts, who, first) => {
      const ctx = callerOf(orm, world, who, drafts);

      const paged = await pageThrough(orm, ctx, first);
      const onePage = await pageThrough(orm, ctx, 100);

      expect(paged).toHaveLength(new Set(paged).size);
      expect(new Set(paged)).toEqual(new Set(onePage));
    }),
    { numRuns: NUM_RUNS },
  );
});

test("invariant: while acting, no self grant narrowed by onlyRecords contributes", async ({
  orm,
  seed,
}) => {
  const world = await seedWorld(orm, seed);

  await fc.assert(
    fc.asyncProperty(grants, fc.constantFrom(...PEOPLE), async (drafts, person) => {
      const who = { person, acting: true };
      const withoutNarrowedSelf = drafts.filter(
        ({ scope, onlyRecords }) => !(scope === "self" && onlyRecords),
      );

      const readable = await readThroughEveryPath(orm, world, callerOf(orm, world, who, drafts));
      const expected = await readThroughEveryPath(
        orm,
        world,
        callerOf(orm, world, who, withoutNarrowedSelf),
      );

      expect(readable).toEqual(expected);
    }),
    { numRuns: NUM_RUNS },
  );
});

/** Each run reads 36 documents through four paths; 30 runs keep a property well under a minute. */
const NUM_RUNS = 30;

const SENSITIVE = new Set(["right_to_work", "identity", "fit_notes", "disciplinary"]);

const PEOPLE = ["ben", "ana", "dan", "priya"] as const;
type Person = (typeof PEOPLE)[number];

/** Whom each scope reaches from each person on the fixed reporting line. */
const REACH: Record<Person, Record<Scope, readonly Person[]>> = {
  ben: {
    self: ["ben"],
    direct_reports: ["ana"],
    all_reports: ["ana", "dan"],
    managers: [],
    all: PEOPLE,
  },
  ana: {
    self: ["ana"],
    direct_reports: ["dan"],
    all_reports: ["dan"],
    managers: ["ben"],
    all: PEOPLE,
  },
  dan: {
    self: ["dan"],
    direct_reports: [],
    all_reports: [],
    managers: ["ana", "ben"],
    all: PEOPLE,
  },
  priya: { self: ["priya"], direct_reports: [], all_reports: [], managers: [], all: PEOPLE },
};

/** A read grant on documents as generated: a scope and, maybe, a record narrowing of any shape. */
interface DraftGrant {
  scope: Scope;
  onlyRecords?: Record<string, unknown>;
}

const scope = fc.constantFrom<Scope>("self", "direct_reports", "all_reports", "managers", "all");
const plainGrant: fc.Arbitrary<DraftGrant> = fc.record({ scope });
const narrowedGrant: fc.Arbitrary<DraftGrant> = fc.record({
  scope,
  onlyRecords: fc.record({
    category: fc.subarray([...EMPLOYEE_DOCUMENT_CATEGORIES, "unknown_key"]),
  }),
});
const malformedGrant: fc.Arbitrary<DraftGrant> = fc.record({
  scope,
  onlyRecords: fc.oneof(
    fc.record({ other: fc.subarray(EMPLOYEE_DOCUMENT_CATEGORIES) }),
    fc.record({
      category: fc.subarray(EMPLOYEE_DOCUMENT_CATEGORIES),
      other: fc.subarray(EMPLOYEE_DOCUMENT_CATEGORIES),
    }),
    fc.constant({ category: "contract" }),
    fc.constant({ category: [] }),
    fc.constant({ category: ["unknown_key"] }),
  ),
});
const anyGrant = fc.oneof(plainGrant, narrowedGrant, malformedGrant);
const grants = fc.array(anyGrant, { maxLength: 4 });
const caller = fc.record({ person: fc.constantFrom(...PEOPLE), acting: fc.boolean() });

interface World {
  employeeIds: Record<Person, string>;
  /** Every seeded document by id: whose it is and its category. */
  documents: Map<string, { employee: Person; category: string }>;
}

/** The four people on the fixed reporting line, each with one document in every employee category. */
async function seedWorld(orm: Orm, seed: TestSeed): Promise<World> {
  const employeeIds = {
    ben: (await seed.employee({ firstName: "Ben", lastName: "Okafor" })).id,
    ana: (await seed.employee({ firstName: "Ana", lastName: "Silva" })).id,
    dan: (await seed.employee({ firstName: "Dan", lastName: "Reyes" })).id,
    priya: (await seed.employee({ firstName: "Priya", lastName: "Shah" })).id,
  };
  await seed.manager(employeeIds.ana, employeeIds.ben);
  await seed.manager(employeeIds.dan, employeeIds.ana);
  const documents = new Map<string, { employee: Person; category: string }>();
  for (const employee of PEOPLE) {
    const ids = await addDocuments(orm, ADMIN, employeeIds[employee], EMPLOYEE_DOCUMENT_CATEGORIES);
    for (const [category, id] of Object.entries(ids)) documents.set(id, { employee, category });
  }
  return { employeeIds, documents };
}

/** The person holding only `drafts` as Employee, or an admin acting as them. */
function callerOf(
  orm: Orm,
  world: World,
  { person, acting }: { person: Person; acting: boolean },
  drafts: readonly DraftGrant[],
): SecurityContext {
  const grantsOfRun: Grant[] = drafts.map(({ scope, onlyRecords }, index) => ({
    key: `document.read.${index}`,
    object: "document",
    actions: ["read"],
    scope,
    ...(onlyRecords && { onlyRecords: onlyRecords as Grant["onlyRecords"] }),
  }));
  const definitions = {
    ...PERMISSION_PROFILES,
    EMPLOYEE: { builtIn: true, grants: grantsOfRun, operations: [] },
  };
  const employeeId = world.employeeIds[person];
  if (!acting) return signedIn(orm, { employeeId, profiles: ["EMPLOYEE"], definitions });
  const actor = signedIn(orm, { employeeId: null, profiles: ["EMPLOYEE", "ADMIN"] });
  return actingAs(orm, { actor, employeeId, definitions });
}

/** The ids each reading path returns to `ctx`, every seeded document tried. */
async function readThroughEveryPath(orm: Orm, world: World, ctx: SecurityContext) {
  const documents = documentService(orm);
  const listFor = new Set<string>();
  for (const employeeId of Object.values(world.employeeIds)) {
    const listed = await documents.listFor(ctx, employeeId);
    for (const { documents: inCategory } of listed?.categories ?? []) {
      for (const { id } of inCategory) listFor.add(id);
    }
  }
  const own = await documents.listFor(ctx, ctx.user!.employeeId!);
  const list = new Set([
    ...(await pageThrough(orm, ctx, 100)),
    ...(own?.categories ?? []).flatMap(({ documents: inCategory }) =>
      inCategory.map(({ id }) => id),
    ),
  ]);
  const download = new Set<string>();
  for (const id of world.documents.keys()) {
    if (await documents.readDownload(ctx, id)) download.add(id);
  }
  const recordType = await readableIds(orm, world, ctx);
  return { listFor, list, download, recordType };
}

/** The ids the document record type lets `ctx` read, every seeded document tried. */
async function readableIds(orm: Orm, world: World, ctx: SecurityContext) {
  const reader = createRecordHistoryReaderService(orm, { document: documentRecordTypeFor(orm) });
  return new Set(await reader.filterReadable(ctx, "document", [...world.documents.keys()]));
}

/** Every id `list` returns to `ctx`, page after page of `first`, in the order paged. */
async function pageThrough(orm: Orm, ctx: SecurityContext, first: number) {
  const ids: string[] = [];
  let after: string | undefined;
  do {
    const page = await documentService(orm).list(ctx, { first, after });
    ids.push(...page.edges.map(({ node }) => node.id));
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor! : undefined;
  } while (after);
  return ids;
}
