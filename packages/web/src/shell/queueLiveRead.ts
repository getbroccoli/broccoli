/** What a caller asks for: a read after a burst of live messages, and its way to stop. */
export interface LiveRead {
  /** Asks for a read, or one more after the read now running. */
  request: () => void;
  /** Reads now, or as soon as the current read finishes. */
  requestNow: () => void;
  /** Drops a read still to come, as the page that asked for it is gone. */
  dispose: () => void;
}

/**
 * Runs `read` once per burst of messages, `delayMs` after the first, and never lets it join a read
 * already on its way: a message arriving during a read makes one more read after it, so an older
 * answer never lands after a newer one.
 */
export function queueLiveRead(read: () => Promise<void>, delayMs: number): LiveRead {
  let due: ReturnType<typeof setTimeout> | undefined;
  let reading = false;
  let queued = false;
  let disposed = false;
  const run = async (): Promise<void> => {
    if (disposed) return;
    clearTimeout(due);
    due = undefined;
    if (reading) {
      queued = true;
      return;
    }
    queued = false;
    reading = true;
    try {
      await read();
    } catch {
      // The read itself says what a failure means; the queue keeps going, so the next message reads.
    } finally {
      reading = false;
      if (queued) void run();
    }
  };
  return {
    request: () => {
      if (disposed || queued || due !== undefined) return;
      due = setTimeout(() => void run(), delayMs);
    },
    requestNow: () => void run(),
    dispose: () => {
      disposed = true;
      clearTimeout(due);
      due = undefined;
    },
  };
}
