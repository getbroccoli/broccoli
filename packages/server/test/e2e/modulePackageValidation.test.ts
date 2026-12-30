import { execFileSync } from "node:child_process";
import { gzipSync, gunzipSync } from "node:zlib";
import { beforeAll } from "vitest";
import { SDK_VERSION } from "@getbroccoli/sdk/module";
import { fileStorage } from "@getbroccoli/api/testing";
import {
  archiveWithManifest,
  digestOf,
  expect,
  expectEmptyUpload,
  modulePackages,
  sandboxAgentTest as test,
  sandboxExampleArchive,
  storedFileIds,
  uploadLink,
  uploadPackage,
  WEB_SDK_VERSION,
} from "#test/support";

type ExampleManifest = {
  id: string;
  version: string;
  sdk: string;
  webSdk: string;
  dependsOn: string[];
};

let bytes: Buffer<ArrayBuffer>;
let manifest: ExampleManifest;
beforeAll(() => {
  bytes = sandboxExampleArchive("0.1.1").bytes;
  manifest = JSON.parse(
    execFileSync("tar", ["-xOzf", "-", "broccoli-module.json"], {
      input: bytes,
      encoding: "utf8",
    }),
  ) as ExampleManifest;
}, 60_000);

test.for(["non-gzip", "checksum", "missing web", "SDK range", "web SDK range", "size"] as const)(
  "a refused %s upload leaves its ticket reusable and storage empty",
  async (kind, { env, slotAgent, orm }) => {
    let body: Buffer<ArrayBuffer> = bytes;
    const invalid = "This package isn't a valid module package: ";
    let error = invalid + "its archive is not a valid module package.";
    if (kind === "non-gzip") body = Buffer.from("service request");
    if (kind === "checksum") {
      const tar = gunzipSync(bytes);
      tar[99] = 1;
      body = gzipSync(tar);
    }
    if (kind === "missing web") {
      body = Buffer.from(archiveWithManifest(bytes, env.dataDir, { web: undefined }));
      error = invalid + "its manifest or declared migration files are invalid.";
    }
    if (kind === "SDK range" || kind === "web SDK range") {
      const web = kind === "web SDK range";
      body = Buffer.from(
        archiveWithManifest(bytes, env.dataDir, web ? { webSdk: "^9.0.0" } : { sdk: "^9.0.0" }),
      );
      const version = web ? WEB_SDK_VERSION : SDK_VERSION;
      error = `This package needs ${web ? "web SDK" : "SDK"} ^9.0.0, but Broccoli runs ${version}.`;
    }
    if (kind === "size") {
      body = Buffer.alloc(16 * 1024 * 1024 + 1);
      error = "This package is larger than 16 MiB.";
    }
    const { url, ticket } = await uploadLink(env, slotAgent.accessToken);
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await uploadPackage(url, ticket, body);
      expect(response.status).toBe(kind === "size" ? 413 : 400);
      expect(await response.json()).toEqual({ error });
      await expectEmptyUpload(orm);
    }
  },
);

test("stores the exact archive, its manifest requirements and its uploader", async ({
  env,
  slotAgent,
  orm,
}) => {
  const { url, ticket } = await uploadLink(env, slotAgent.accessToken);
  const response = await uploadPackage(url, ticket, bytes);
  expect(response.status).toBe(201);
  const saved = (await response.json()) as { packageId: string };
  const digest = digestOf(bytes);
  expect(saved).toEqual({
    packageId: expect.any(String) as string,
    module: manifest.id,
    version: manifest.version,
    digest,
    startupBytes: expect.any(Number) as number,
    warnings: [],
  });
  const rows = await orm.select().from(modulePackages);
  const ids = await storedFileIds(orm);
  expect(ids).toHaveLength(1);
  const connection = await slotAgent.browser.graphql("{myAgentConnection{id}}");
  const { data } = (await connection.json()) as { data: { myAgentConnection: { id: string } } };
  expect(rows).toEqual([
    {
      id: saved.packageId,
      module: manifest.id,
      version: manifest.version,
      digest,
      manifest: { sdk: manifest.sdk, webSdk: manifest.webSdk, dependsOn: manifest.dependsOn },
      fileId: ids[0],
      submittedBy: slotAgent.user.id,
      viaAgentConnection: data.myAgentConnection.id,
      submittedAt: expect.any(Date) as Date,
    },
  ]);
  expect((await fileStorage.readFile(orm, ids[0]!))!.content.equals(bytes)).toBe(true);
});
