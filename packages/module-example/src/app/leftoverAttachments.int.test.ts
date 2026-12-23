import { eq, sql } from "@getbroccoli/sdk/db";

import {
  attachmentItems,
  expect,
  ITEM_TYPE,
  leftoverAttachmentService,
  recordAttachmentService,
  storedFileIds,
  SYSTEM,
  test,
} from "#test/support";
import { exampleItems } from "../db";

test("the clean-up deletes the files of a record that is gone and keeps the others", async ({
  orm,
  seed,
}) => {
  const { registry, coordinator, item, otherItem, input } = await attachmentItems(orm, seed);
  const service = recordAttachmentService(orm, registry);
  await service.add(coordinator, input);
  const kept = await service.add(coordinator, { ...input, recordId: otherItem });
  await orm.delete(exampleItems).where(eq(exampleItems.id, item));

  await leftoverAttachmentService(orm, registry).deleteLeftovers(SYSTEM);

  expect(await storedFileIds(orm)).toHaveLength(1);
  expect((await service.list(coordinator, ITEM_TYPE, otherItem, {})).edges).toMatchObject([
    { node: { id: kept.id } },
  ]);
});

test("the clean-up keeps the files of a type whose module is off", async ({ orm, seed }) => {
  const { registry, coordinator, item, input } = await attachmentItems(orm, seed);
  await recordAttachmentService(orm, registry).add(coordinator, input);
  await orm.delete(exampleItems).where(eq(exampleItems.id, item));

  await leftoverAttachmentService(orm, {}).deleteLeftovers(SYSTEM);

  expect(await storedFileIds(orm)).toHaveLength(1);
});

test("the clean-up reaches the other types when one cannot load its records", async ({
  orm,
  seed,
}) => {
  const { registry, coordinator, item, input } = await attachmentItems(orm, seed);
  const brokenType = "acme.example.Asset";
  const both = { ...registry, [brokenType]: registry[ITEM_TYPE] };
  const service = recordAttachmentService(orm, both);
  await service.add(coordinator, input);
  await service.add(coordinator, { ...input, recordType: brokenType });
  await orm.delete(exampleItems).where(eq(exampleItems.id, item));
  const failing = {
    ...both,
    [brokenType]: {
      ...both[brokenType],
      loadRecords: () => Promise.reject(new Error("The database is away")),
    },
  };

  await expect(leftoverAttachmentService(orm, failing).deleteLeftovers(SYSTEM)).rejects.toThrow(
    "Some record types kept leftover attachments",
  );

  const { rows } = await orm.execute(sql`select record_type from record_attachments`);
  expect(rows).toEqual([{ record_type: brokenType }]);
});
