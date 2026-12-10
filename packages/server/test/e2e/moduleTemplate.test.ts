import { readFileSync } from "node:fs";

import { sql } from "drizzle-orm";
import { afterAll, beforeAll, onTestFinished } from "vitest";
import { fileStorage as files } from "@getbroccoli/api/testing";

import {
  buildTemplatePackage,
  databaseFor,
  expect,
  signInEmployee,
  test,
  TestEnv,
} from "#test/support";

let built: ReturnType<typeof buildTemplatePackage>;

beforeAll(() => {
  built = buildTemplatePackage();
}, 300_000);
afterAll(() => built?.[Symbol.dispose]());

test("runs the module that npm create scaffolds", async () => {
  const env = await TestEnv.start();
  onTestFinished(() => env.stop());
  await env.seed.owner();
  const orm = databaseFor(env);
  const content = readFileSync(built.path);
  const fileId = await files.storeFile(orm, { content, mimeType: "application/gzip" });
  const { version } = templateManifest();

  await env.restart({
    modulePackages: [{ moduleId: "acme.parking", version, digest: built.digest, fileId }],
  });

  const sam = await signInEmployee(env, "Sam");
  const response = await sam.browser.graphql("{ recordTypes { recordType } appMenu { path } }");
  expect(await response.json()).toMatchObject({
    data: {
      recordTypes: expect.arrayContaining([
        { recordType: "acme.parking.Space" },
        { recordType: "acme.parking.Booking" },
        { recordType: "acme.parking.Rules" },
      ]) as unknown,
      appMenu: [{ path: "/spaces" }, { path: "/parking-rules" }],
    },
  });
  const result = await orm.execute(
    sql`select count(*)::int as count from drizzle.__parking_migrations`,
  );
  expect(result.rows).toEqual([{ count: 1 }]);
});

function templateManifest(): { version: string } {
  const file = new URL("../../../create-module/template/broccoli-module.json", import.meta.url);
  return JSON.parse(readFileSync(file, "utf8")) as { version: string };
}
