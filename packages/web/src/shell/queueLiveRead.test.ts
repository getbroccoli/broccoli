import { expect, it, vi } from "vitest";

import { queueLiveRead } from "./queueLiveRead";

it("queues a fresh read when nudged during a read", async () => {
  vi.useFakeTimers();
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  const read = vi.fn(() => second.promise).mockReturnValueOnce(first.promise);
  const queue = queueLiveRead(read, 100);
  try {
    queue.request();
    queue.request();
    await vi.advanceTimersByTimeAsync(100);
    expect(read).toHaveBeenCalledTimes(1);

    queue.request();
    queue.request();
    await vi.advanceTimersByTimeAsync(100);
    expect(read).toHaveBeenCalledTimes(1);

    first.resolve();
    await vi.advanceTimersByTimeAsync(100);
    expect(read).toHaveBeenCalledTimes(2);

    second.resolve();
    await vi.advanceTimersByTimeAsync(100);
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    queue.dispose();
    vi.useRealTimers();
  }
});

it("reads a burst one delay after its first notice", async () => {
  vi.useFakeTimers();
  const read = vi.fn(() => Promise.resolve());
  const queue = queueLiveRead(read, 100);
  try {
    queue.request();
    await vi.advanceTimersByTimeAsync(80);
    queue.request();
    await vi.advanceTimersByTimeAsync(20);

    expect(read).toHaveBeenCalledTimes(1);
  } finally {
    queue.dispose();
    vi.useRealTimers();
  }
});

it("drops a newer notice on disposal after an overdue follow-up starts", async () => {
  vi.useFakeTimers();
  const first = Promise.withResolvers<void>();
  const read = vi.fn(() => Promise.resolve()).mockReturnValueOnce(first.promise);
  const queue = queueLiveRead(read, 100);
  try {
    queue.request();
    await vi.advanceTimersByTimeAsync(100);
    queue.request();
    await vi.advanceTimersByTimeAsync(100);
    queue.request();
    first.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(2);

    queue.dispose();
    await vi.advanceTimersByTimeAsync(100);
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    queue.dispose();
    vi.useRealTimers();
  }
});

it("reads immediately after a held read when a reconnect precedes later notices", async () => {
  vi.useFakeTimers();
  const first = Promise.withResolvers<void>();
  const read = vi.fn(() => Promise.resolve()).mockReturnValueOnce(first.promise);
  const queue = queueLiveRead(read, 100);
  try {
    queue.request();
    await vi.advanceTimersByTimeAsync(100);
    queue.requestNow();
    queue.request();
    await vi.advanceTimersByTimeAsync(20);
    queue.request();
    expect(read).toHaveBeenCalledTimes(1);

    first.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(100);
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    queue.dispose();
    vi.useRealTimers();
  }
});
