import express from "express";
import { onTestFinished } from "vitest";
import type { Orm } from "@getbroccoli/sdk/db";

import { expect, startSimpleHttpServer, storedFileIds, test, fileStorage } from "#test/support";

import { sendDownload, sendFile } from ".";

test("serves stored bytes with their MIME type, immutable private caching and nosniff", async ({
  orm,
  transact,
}) => {
  const content = Buffer.from([0, 1, 127, 128, 255]);
  const fileId = await transact((tx) =>
    fileStorage.storeFile(tx, { content, mimeType: "application/octet-stream" }),
  );
  const url = await startFileServer(orm);

  const response = await fetch(`${url}/${fileId}`);

  expect(response.status).toBe(200);
  expect(Buffer.from(await response.arrayBuffer())).toEqual(content);
  expect(response.headers.get("content-type")).toBe("application/octet-stream");
  expect(response.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
});

test("returns 404 for a null file", async ({ orm }) => {
  const url = await startFileServer(orm);

  const response = await fetch(`${url}/00000000-0000-4000-8000-000000000001`);

  expect(response.status).toBe(404);
});

test("keeps stored files when deleting an empty list", async ({ orm, transact }) => {
  const fileId = await transact((tx) =>
    fileStorage.storeFile(tx, {
      content: Buffer.from("file"),
      mimeType: "application/octet-stream",
    }),
  );

  await transact((tx) => fileStorage.deleteFiles(tx, []));

  expect(await storedFileIds(orm)).toEqual([fileId]);
});

test("keeps stored files when deleting an unknown id", async ({ orm, transact }) => {
  const fileId = await transact((tx) =>
    fileStorage.storeFile(tx, {
      content: Buffer.from("file"),
      mimeType: "application/octet-stream",
    }),
  );

  await transact((tx) => fileStorage.deleteFiles(tx, ["00000000-0000-4000-8000-000000000001"]));

  expect(await storedFileIds(orm)).toEqual([fileId]);
});

test("does not keep a file when its transaction rolls back", async ({ orm, transact }) => {
  await expect(
    transact(async (tx) => {
      await fileStorage.storeFile(tx, {
        content: Buffer.from("file"),
        mimeType: "application/octet-stream",
      });
      throw new Error("Work failed");
    }),
  ).rejects.toThrow("Work failed");

  expect(await storedFileIds(orm)).toEqual([]);
});

test("downloads a text file with its Unicode name and private download headers", async ({
  orm,
  transact,
}) => {
  const content = Buffer.from("notes for the meeting");
  const name = "会議.txt";
  const fileId = await transact((tx) =>
    fileStorage.storeFile(tx, { content, mimeType: "text/plain" }),
  );
  const app = express().get("/", async (_request, response) => {
    const file = await fileStorage.readFile(orm, fileId);
    sendDownload(file && { ...file, name }, response);
  });
  const server = await startSimpleHttpServer(app);
  onTestFinished(server.stop);

  const response = await fetch(server.url);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-disposition")).toBe(
    `attachment; filename="??.txt"; filename*=UTF-8''%E4%BC%9A%E8%AD%B0.txt`,
  );
  expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
  expect(response.headers.get("cross-origin-resource-policy")).toBe("same-origin");
  expect(Buffer.from(await response.arrayBuffer())).toEqual(content);
});

async function startFileServer(orm: Orm): Promise<string> {
  const app = express().get("/:fileId", async (request, response) => {
    const file = await fileStorage.readFile(orm, request.params.fileId);
    sendFile(file, response);
  });
  const server = await startSimpleHttpServer(app);
  onTestFinished(server.stop);
  return server.url;
}
