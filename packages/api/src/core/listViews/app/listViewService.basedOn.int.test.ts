import { expect, listViewService, OWNER, test } from "#test/support";

const COPY = { listId: "assets", name: "Overdue copy", basedOn: "overdue", chips: [] };

test("remembers the module view an own view was copied from after later saves", async ({
  orm,
  seed,
}) => {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });
  const views = listViewService(orm);
  const { id } = await views.save(OWNER, COPY);

  await views.save(OWNER, { listId: COPY.listId, id, name: "Late", chips: [] });

  expect(await views.list(OWNER, COPY.listId)).toEqual([
    expect.objectContaining({ id, name: "Late", builtIn: null, basedOn: "overdue" }),
  ]);
});

test.for([
  { reason: "that is not a view slug", input: { basedOn: "not a slug" } },
  { reason: "on a module view's own row", input: { builtIn: "assigned" } },
])("refuses a copied view $reason", async ({ input }, { orm, seed }) => {
  await seed.user({ id: OWNER.user!.userId, email: "owner@example.com" });

  await expect(listViewService(orm).save(OWNER, { ...COPY, ...input })).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "basedOn", code: "invalid" }],
  });
});
