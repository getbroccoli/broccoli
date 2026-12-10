import { readFileSync } from "node:fs";

import { expect, modulePackages, sandboxTest as test, uploadTicket } from "#test/support";
// eslint-disable-next-line boundaries/no-unknown-dependencies -- Use Example's test-only packager without a runtime dependency from the API to Example.
import { buildExampleVersion } from "../../../../../module-example/test/support/buildExampleVersion";

test("refuses different contents for the same module version and keeps the original package", async ({
  live,
  orm,
}) => {
  using original = buildExampleVersion({ version: "0.1.1" });
  using changed = buildExampleVersion({ version: "0.1.1", addMigration: true });
  const { service, ticket } = await uploadTicket(live);
  const { uploaded } = await service.storeUpload(live.agent, {
    ticket,
    bytes: readFileSync(original.path),
  });
  const next = await uploadTicket(live);

  await expect(
    service.storeUpload(live.agent, { ticket: next.ticket, bytes: readFileSync(changed.path) }),
  ).rejects.toMatchObject({
    code: "CONFLICT",
    message: "acme.example 0.1.1 already exists with different contents. Raise the version.",
  });
  expect(await orm.select({ id: modulePackages.id }).from(modulePackages)).toEqual([
    { id: uploaded.packageId },
  ]);
});

test("accepts the same bytes again and returns the existing package", async ({ live }) => {
  using archive = buildExampleVersion({ version: "0.1.1" });
  const bytes = readFileSync(archive.path);
  const { service, ticket } = await uploadTicket(live);
  const { uploaded } = await service.storeUpload(live.agent, { ticket, bytes });
  const next = await uploadTicket(live);

  const repeated = await service.storeUpload(live.agent, { ticket: next.ticket, bytes });

  expect(repeated).toEqual({ uploaded, created: false });
});
