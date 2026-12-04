/** The screen runs people have open, in this process's memory and never stored. */
export interface ScreenRuns {
  /** Opens a screen run for the user and returns its id; beyond 20 open runs, the user's oldest is dropped. */
  start(userId: string): string;
  /** Drops the user's screen run; false when it is gone, idle for a day, or someone else's. */
  close(userId: string, id: string): boolean;
}

/** How long a screen run may stay idle before it is dropped. */
const SCREEN_RUN_IDLE_LIMIT_MS = 24 * 60 * 60 * 1000;

/** Most screen runs one user keeps open, as one per open tab; more go oldest first, bounding the memory. */
const MAX_OPEN_SCREEN_RUNS_PER_USER = 20;

/** Screen runs, each dropped once closed, idle for a day or crowded out, so leaving a page never needs a close. */
export function createScreenRuns(clock: { now: () => Date; newId: () => string }): ScreenRuns {
  // In opening order, as nothing touches a run after it opens: the idle ones come first.
  const open = new Map<string, { userId: string; openedAt: number }>();
  const openByUser = new Map<string, Set<string>>();
  const drop = (id: string) => {
    const run = open.get(id);
    if (!run) return false;
    open.delete(id);
    const ids = openByUser.get(run.userId)!;
    ids.delete(id);
    if (ids.size === 0) openByUser.delete(run.userId);
    return true;
  };
  const dropIdle = () => {
    const now = clock.now().getTime();
    for (const [id, { openedAt }] of open) {
      if (now - openedAt < SCREEN_RUN_IDLE_LIMIT_MS) return;
      drop(id);
    }
  };
  return {
    start(userId) {
      dropIdle();
      const ids = openByUser.get(userId) ?? new Set<string>();
      if (ids.size >= MAX_OPEN_SCREEN_RUNS_PER_USER) drop(ids.values().next().value!);
      const id = clock.newId();
      open.set(id, { userId, openedAt: clock.now().getTime() });
      openByUser.set(userId, ids.add(id));
      return id;
    },
    close(userId, id) {
      dropIdle();
      return open.get(id)?.userId === userId && drop(id);
    },
  };
}
