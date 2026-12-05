import { expect, test } from "vitest";

import { checkTarEntries, readTarArchive, readTarHeader } from "./tarArchive";

test.each(["1", "2", "3", "4", "6", "x", "g", "L", "K"])("refuses tar entry type %s", (type) => {
  expect(() => checkTarEntries([{ path: "server/a", type, size: 0 }])).toThrow(
    "An entry is neither a regular file nor a directory.",
  );
});

test("refuses a directory entry with a nonzero size", () => {
  expect(() => checkTarEntries([{ path: "server", type: "5", size: 512 }])).toThrow(
    new Error("A directory entry holds data."),
  );
});

test.each([
  "/a",
  "server/../a",
  "server/./a",
  "a\\b",
  "server/.hidden",
  "other/a",
  "broccoli-module.json/x",
  "server//a",
  "server/" + "a".repeat(94),
  "server" + "/a".repeat(16),
])("refuses the tar entry path %s", (path) => {
  expect(() => checkTarEntries([{ path, type: "0", size: 0 }])).toThrow(
    "An entry's path is not allowed.",
  );
});

test("refuses two entries with the same path after stripping the directory slash", () => {
  expect(() =>
    checkTarEntries([
      { path: "server/", type: "5", size: 0 },
      { path: "server", type: "0", size: 0 },
    ]),
  ).toThrow("Two entries have one path.");
});

test("refuses a file that is also a parent of another entry", () => {
  expect(() =>
    checkTarEntries([
      { path: "server/a/b.txt", type: "0", size: 0 },
      { path: "server/a", type: "0", size: 0 },
    ]),
  ).toThrow("A file is also the parent of another entry.");
});

test("refuses an archive with 1001 entries", () => {
  const headers = Array.from({ length: 1001 }, (_, index) => ({
    path: `server/${index}`,
    type: "0",
    size: 0,
  }));

  expect(() => checkTarEntries(headers)).toThrow("The archive has more than 1000 entries.");
});

test("accepts the manifest, code and migrations of an ordinary package", () => {
  const paths = [
    "broccoli-module.json",
    "server/",
    "server/index.mjs",
    "web/",
    "web/index.js",
    "drizzle/",
    "drizzle/meta/",
    "drizzle/meta/_journal.json",
  ];

  expect(() =>
    checkTarEntries(paths.map((path) => ({ path, type: path.endsWith("/") ? "5" : "0", size: 0 }))),
  ).not.toThrow();
});

test.each([
  ["POSIX", "ustar\u000000"],
  ["empty", ""],
])("refuses a header with %s magic", (_, magic) => {
  const block = Buffer.alloc(512);
  block.write(magic, 257);

  expect(() => readTarHeader(block)).toThrow("A header has another magic than GNU tar's.");
});

test("refuses a header whose checksum differs from its bytes", () => {
  const block = headerBlock();
  block.write("web", 0);

  expect(() => readTarHeader(block)).toThrow("A header's checksum does not match.");
});

test("refuses a header with a non-octal size", () => {
  expect(() => readTarHeader(headerBlock("8"))).toThrow("A header's size is not octal.");
});

test("refuses an archive ending partway through a block", () => {
  expect(() => readTarArchive(Buffer.alloc(513))).toThrow(
    "The archive is not a whole number of 512-byte blocks.",
  );
});

test("refuses an archive without an end marker", () => {
  expect(() => readTarArchive(headerBlock())).toThrow("The archive has no end marker.");
});

test("refuses a header following a single zero block", () => {
  const blocks = Buffer.concat([Buffer.alloc(512), headerBlock()]);

  expect(() => readTarArchive(blocks)).toThrow("A single zero block is followed by more data.");
});

test("refuses data following the archive's end marker", () => {
  const blocks = Buffer.alloc(1536);
  blocks.write("a", 1024);

  expect(() => readTarArchive(blocks)).toThrow("Data follows the archive's end marker.");
});

test("refuses an archive ending before its entry's data", () => {
  expect(() => readTarArchive(headerBlock("1"))).toThrow("An entry's data is cut short.");
});

function headerBlock(size = "0") {
  const block = Buffer.alloc(512);
  block.write("server/a", 0);
  block.write(size, 124);
  block.fill(" ", 148, 156);
  block.write("0", 156);
  block.write("ustar  \0", 257);
  const sum = block.reduce((total, byte) => total + byte, 0);
  block.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
  return block;
}
