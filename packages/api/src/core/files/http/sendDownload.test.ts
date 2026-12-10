import express from "express";
import { expect, onTestFinished, test } from "vitest";

import { startSimpleHttpServer } from "#test/support";

import { sendDownload } from "./sendDownload";

const file = {
  name: "Ana's contract.pdf",
  mimeType: "application/pdf",
  content: Buffer.from("%PDF-1.7"),
};

test("inline swaps only the disposition and adds frame-ancestors", async () => {
  const attachment = await download({ inline: false });
  const inline = await download({ inline: true });

  expect(inline.get("content-disposition")).toBe(
    attachment.get("content-disposition")!.replace(/^attachment/, "inline"),
  );
  expect(inline.get("content-security-policy")).toBe(
    "default-src 'none'; sandbox; frame-ancestors 'self'",
  );
  expect(attachment.get("content-security-policy")).toBe("default-src 'none'; sandbox");
  for (const header of [
    "content-type",
    "cache-control",
    "x-content-type-options",
    "cross-origin-resource-policy",
  ]) {
    expect(inline.get(header)).toBe(attachment.get(header));
  }
});

async function download(options: { inline: boolean }): Promise<Headers> {
  const app = express().get("/", (_request, response) => {
    sendDownload(file, response, options);
  });
  const server = await startSimpleHttpServer(app);
  onTestFinished(server.stop);
  return (await fetch(server.url)).headers;
}
