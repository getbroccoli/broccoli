import { beforeEach, describe, expect, it, vi } from "vitest";

describe("session reads", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("a settled read leaves the next read to the cache", async () => {
    const { startSessionRead } = await import("./sessionRead");
    const read = startSessionRead();

    read.read(true);

    expect(startSessionRead().unread).toBe(false);
  });

  it("a read still in setup leaves the next read to the API", async () => {
    const { startSessionRead } = await import("./sessionRead");
    const read = startSessionRead();

    read.read(false);

    expect(startSessionRead().unread).toBe(true);
  });

  it("forgetting the session during a read keeps the next read for the API", async () => {
    const { forgetSession, startSessionRead } = await import("./sessionRead");
    const read = startSessionRead();

    forgetSession();
    read.read(true);

    expect(startSessionRead().unread).toBe(true);
  });
});
