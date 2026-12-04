/** A run of a manual process that someone opened: kept in memory, never stored, until it changes something. */
export interface ScreenRun {
  id: string;
  moduleId: string;
  processKey: string;
  /** The step whose page shows now. */
  stepKey: string;
  /** The signed-in user who opened it, the only one who may act on it. */
  userId: string;
  /** The record it is about; null for one about whoever opened it. */
  subject: { recordType: string; recordId: string } | null;
}

/** The screen runs people have open, in this process's memory. */
export interface ScreenRuns {
  /** Keeps a new screen run in memory. */
  start(run: Omit<ScreenRun, "id">): ScreenRun;
  /** Drops the user's screen run; false when it is gone, idle for a day, or someone else's. */
  close(userId: string, id: string): boolean;
}

/** How long a screen run may stay idle before it is dropped. */
const SCREEN_RUN_IDLE_LIMIT_MS = 24 * 60 * 60 * 1000;

/** Screen runs, each dropped once closed or idle for a day, so leaving a page never needs a close. */
export function createScreenRuns(clock: { now: () => Date; newId: () => string }): ScreenRuns {
  const open = new Map<string, { run: ScreenRun; lastActiveAt: number }>();
  const dropIdle = () => {
    const now = clock.now().getTime();
    for (const [id, { lastActiveAt }] of open) {
      if (now - lastActiveAt >= SCREEN_RUN_IDLE_LIMIT_MS) open.delete(id);
    }
  };
  return {
    start(fields) {
      dropIdle();
      const run = { ...fields, id: clock.newId() };
      open.set(run.id, { run, lastActiveAt: clock.now().getTime() });
      return run;
    },
    close(userId, id) {
      dropIdle();
      if (open.get(id)?.run.userId !== userId) return false;
      return open.delete(id);
    },
  };
}
