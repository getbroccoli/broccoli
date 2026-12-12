/**
 * Whether the next session read must reach the API. Once setup is done, navigation reads the
 * session from the cache: the caller's own changes clear the cache, reload the page or call
 * `forgetSession`, and someone else's show once the tab is shown again.
 */
let unread = true;
/** Counts `forgetSession` calls, so a read that began before one does not undo it. */
let forgotten = 0;

/** Makes the next session read reach the API, such as after a change of the caller's access. */
export function forgetSession(): void {
  unread = true;
  forgotten += 1;
}

/**
 * Starts a session read: whether it must reach the API, and how to record its answer. One still
 * in setup stays unread, as setup moves on elsewhere.
 */
export function startSessionRead(): { unread: boolean; read: (settled: boolean) => void } {
  const startedAt = forgotten;
  return {
    unread,
    read: (settled) => {
      if (forgotten === startedAt) unread = !settled;
    },
  };
}
