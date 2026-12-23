import { expect, it } from "vitest";

import type { DocumentUploadRefusal } from "../uploadDocument";

import { addFiles, chosenFile, type ChosenFile } from "./addFiles";

const FILES = ["a.pdf", "b.pdf", "c.pdf"].map((name) => chosenFile(new File(["x"], name)));

it("adds every file in order, one at a time", async () => {
  const progress: string[] = [];

  await addFiles({
    files: FILES,
    signal: new AbortController().signal,
    onProgress: (files) => progress.push(files.map(({ status }) => status).join(" ")),
    upload: () => Promise.resolve(null),
  });

  expect(progress).toEqual([
    "adding waiting waiting",
    "added waiting waiting",
    "added adding waiting",
    "added added waiting",
    "added added adding",
    "added added added",
  ]);
});

it("keeps a refused file with its reason and adds the rest", async () => {
  const { sent, left } = await add({ "b.pdf": { code: "file_content_mismatch", field: "file" } });

  expect(sent).toEqual(["a.pdf", "b.pdf", "c.pdf"]);
  expect(left).toEqual([["b.pdf", "file_content_mismatch"]]);
});

it("never sends a file the browser refused, and keeps it with its reason", async () => {
  const sent: string[] = [];
  const { left } = await addFiles({
    files: [chosenFile(new File(["x"], "setup.exe")), ...FILES],
    signal: new AbortController().signal,
    onProgress: () => {},
    upload: ({ name }) => {
      sent.push(name);
      return Promise.resolve(null);
    },
  });

  expect(sent).toEqual(["a.pdf", "b.pdf", "c.pdf"]);
  expect(left.map(codeByName)).toEqual([["setup.exe", "unsupported_file"]]);
});

it("does not send a file again whose content was refused, but does one whose upload failed", async () => {
  const [mismatched, failed] = FILES;
  const sent: string[] = [];
  const { left } = await addFiles({
    files: [
      { ...mismatched!, refusal: { code: "file_content_mismatch", field: "file" } },
      { ...failed!, refusal: { code: "upload_failed" } },
    ],
    signal: new AbortController().signal,
    onProgress: () => {},
    upload: ({ name }) => {
      sent.push(name);
      return Promise.resolve(null);
    },
  });

  expect(sent).toEqual(["b.pdf"]);
  expect(left.map(codeByName)).toEqual([["a.pdf", "file_content_mismatch"]]);
});

it("keeps a file whose upload fails and adds the rest", async () => {
  const { left } = await addFiles({
    files: FILES,
    signal: new AbortController().signal,
    onProgress: () => {},
    upload: ({ name }) =>
      name === "a.pdf" ? Promise.reject(new TypeError("Failed to fetch")) : Promise.resolve(null),
  });

  expect(left.map(codeByName)).toEqual([["a.pdf", "upload_failed"]]);
});

it("lets the current file finish when stopped, and keeps the files it did not send", async () => {
  const { sent, left } = await add({}, { stopAt: "b.pdf" });

  expect(sent).toEqual(["a.pdf", "b.pdf"]);
  expect(left).toEqual([["c.pdf", undefined]]);
});

it("stops at the upload limit", async () => {
  const { sent, left } = await add({ "b.pdf": { code: "rate_limited" } });

  expect(sent).toEqual(["a.pdf", "b.pdf"]);
  expect(left).toEqual([
    ["b.pdf", "rate_limited"],
    ["c.pdf", undefined],
  ]);
});

it.each([
  { code: "forbidden" },
  { code: "not_found" },
  { code: "unauthenticated" },
  { code: "unknown_category", field: "category" },
  { code: "invalid_folder", field: "folderId" },
])("stops when every file would be refused alike: $code", async (refusal) => {
  const { sent, left, placeRefusal } = await add({ "b.pdf": refusal });

  expect(sent).toEqual(["a.pdf", "b.pdf"]);
  expect(left).toEqual([
    ["b.pdf", undefined],
    ["c.pdf", undefined],
  ]);
  expect(placeRefusal).toEqual(refusal);
});

/** Adds the three files against a route that refuses the named ones. */
async function add(
  refusals: Record<string, DocumentUploadRefusal> = {},
  { stopAt }: { stopAt?: string } = {},
) {
  const stop = new AbortController();
  const sent: string[] = [];
  const result = await addFiles({
    files: FILES,
    signal: stop.signal,
    onProgress: () => {},
    upload: ({ name }) => {
      sent.push(name);
      if (name === stopAt) stop.abort();
      return Promise.resolve(refusals[name] ?? null);
    },
  });
  return { sent, left: result.left.map(codeByName), placeRefusal: result.placeRefusal };
}

function codeByName({ file, refusal }: ChosenFile) {
  return [file.name, refusal?.code];
}
