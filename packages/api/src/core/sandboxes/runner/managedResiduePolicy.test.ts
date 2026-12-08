import { expect, it } from "vitest";
import { assertCleanupMounts, sandboxIpcIds } from "./managedResiduePolicy";

const roots = { "/sample runs": "tmpfs", "/sample queue": "mqueue" };
const activeMountIds = { "/sample runs": "2", "/sample queue": "3" };
const devices = { "/": 10n, "/sample runs": 20n, "/sample queue": 30n };
const runs = "2 1 0:20 / /sample\\040runs rw - tmpfs tmpfs rw";
const queue = "3 1 0:30 / /sample\\040queue rw - mqueue mqueue rw";
const mounts = [runs, queue].join("\n");

it("recognises each declared mount by its decoded path and filesystem type", () => {
  expect(() => assertCleanupMounts(mounts, devices, roots, activeMountIds)).not.toThrow();
});

it("refuses a directory resolved on mount 9 when its declared mount ID is 2", () => {
  const resolved = { ...activeMountIds, "/sample runs": "9" };
  expect(() => assertCleanupMounts(mounts, devices, roots, resolved)).toThrow();
});

it.each([
  ["absent", runs],
  ["listed twice", mounts + "\n" + queue.replace("3 1 ", "4 1 ")],
  ["the wrong filesystem type", mounts.replace(" - mqueue ", " - tmpfs ")],
])("refuses a declared mount that is %s", (_reason, mountInfo) => {
  expect(() => assertCleanupMounts(mountInfo, devices, roots, activeMountIds)).toThrow();
});

it("refuses a declared mount on the root filesystem device", () => {
  expect(() =>
    assertCleanupMounts(mounts, { ...devices, "/sample queue": 10n }, roots, activeMountIds),
  ).toThrow();
});

it("refuses a subtree mounted on its own device", () => {
  const subtree = runs.replace("0:20 / ", "0:20 /some-subtree ");
  expect(() =>
    assertCleanupMounts([subtree, queue].join("\n"), devices, roots, activeMountIds),
  ).toThrow();
});

it("refuses a cleanup device also mounted at an unrelated path", () => {
  const alias = "4 1 0:20 / /elsewhere rw - tmpfs tmpfs rw";
  expect(() =>
    assertCleanupMounts(mounts + "\n" + alias, devices, roots, activeMountIds),
  ).toThrow();
});

it("refuses two declared cleanup roots on the same device", () => {
  const alias = "4 1 0:20 / /cache rw - tmpfs tmpfs rw";
  expect(() =>
    assertCleanupMounts(
      mounts + "\n" + alias,
      { ...devices, "/cache": 20n },
      { ...roots, "/cache": "tmpfs" },
      { ...activeMountIds, "/cache": "4" },
    ),
  ).toThrow();
});

it.each([
  {
    kind: "shared memory",
    contents: [
      "key shmid perms size cpid lpid nattch uid gid cuid cgid atime dtime ctime rss swap",
      "0 17 600 4096 1 1 0 10001 0 1000 0 0 0 0 0 0",
      "0 18 600 4096 1 1 0 1000 10001 1000 10001 0 0 0 0 0",
    ],
    ids: ["17"],
  },
  {
    kind: "semaphores",
    contents: [
      "key semid perms nsems uid gid cuid cgid otime ctime",
      "0 23 600 1 1000 0 10001 0 0 0",
    ],
    ids: ["23"],
  },
  {
    kind: "message queues",
    contents: [
      "key msqid perms cbytes qnum lspid lrpid uid gid cuid cgid stime rtime ctime",
      "0 32 600 0 0 1 1 10001 0 10001 0 0 0 0",
      "0 33 600 0 0 1 1 0 0 0 0 0 0 0",
      "0 34 600 0 0 1 1 0 0 10001 0 0 0 0",
    ],
    ids: ["32", "34"],
  },
])("selects $kind by owner or creator uid", ({ contents, ids }) => {
  expect(sandboxIpcIds(contents.join("\n"))).toEqual(ids);
});

const semHeader = "key semid perms nsems uid gid cuid cgid otime ctime";

it("selects no IPC ids from an empty table with its header", () => {
  expect(sandboxIpcIds(semHeader + "\n")).toEqual([]);
});

it.each([
  ["missing owner column", semHeader.replace(" uid ", " ")],
  ["missing creator column", semHeader.replace(" cuid ", " ")],
  ["truncated row", semHeader + "\n0 1 600"],
  ["invalid id", semHeader + "\n0 sample 600 1 10001 0 0 0 0 0"],
  ["invalid owner", semHeader + "\n0 1 600 1 sample 0 0 0 0 0"],
])("refuses an IPC table with a %s", (_reason, contents) => {
  expect(() => sandboxIpcIds(contents)).toThrow();
});
