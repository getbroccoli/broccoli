import { ApplicationError } from "@broccoli/sdk";
import type { PublicVisitor } from "@broccoli/sdk/security";

/**
 * Who opens a screen run: a signed-in user with the employee `/me` names on its pages, or a visitor
 * at a public process's link.
 */
export type ScreenRunStarter =
  { userId: string; employeeId: string | null } | { publicVisitor: Readonly<PublicVisitor> };

/** Who may give a run results or close it, as one key: the user, or the visitor at its process. */
export function ownerOf(starter: ScreenRunStarter): string {
  if (!("publicVisitor" in starter)) return starter.userId;
  const { processId, visitorId } = starter.publicVisitor;
  // A user id never starts so, and a visitor's id is theirs at one process only.
  return `public-visitor:${processId}:${visitorId}`;
}

/** Most screen runs one user keeps open, as one per open tab; more go least recently used first, bounding the memory. */
const MAX_OPEN_SCREEN_RUNS_PER_USER = 20;

/** Most changes one user has being stored at once, counted past their runs' close, as each holds its plan in memory. */
export const MAX_PENDING_SAVES_PER_USER = MAX_OPEN_SCREEN_RUNS_PER_USER;

/** Most screen runs a public process's visitors keep open together, whom no account bounds one by one. */
const MAX_OPEN_SCREEN_RUNS_PER_PUBLIC_PROCESS = 1000;

/** Most changes a public process's visitors have being stored at once, so they hold few of the database's connections. */
const MAX_PENDING_SAVES_PER_PUBLIC_PROCESS = 5;

/** Whether the run is in memory and the owner's. */
export function isOwnedBy<Run extends { starter: ScreenRunStarter }>(
  run: Run | undefined,
  owner: string,
): run is Run {
  return !!run && ownerOf(run.starter) === owner;
}

/** The open runs' ids by the group their starter's limit counts them in, least recently used first. */
export function createOpenGroups() {
  const byGroup = new Map<string, Set<string>>();
  return {
    /** Counts the run as its group's most recently used. */
    use(starter: ScreenRunStarter, id: string): void {
      const { group } = limitOf(starter);
      const ids = byGroup.get(group) ?? new Set<string>();
      ids.delete(id);
      byGroup.set(group, ids.add(id));
    },
    remove(starter: ScreenRunStarter, id: string): void {
      const { group } = limitOf(starter);
      const ids = byGroup.get(group)!;
      ids.delete(id);
      if (ids.size === 0) byGroup.delete(group);
    },
    /**
     * Once the starter's group is full, its least recently used run with no save on its way, which a
     * new one crowds out; UNAVAILABLE when every one has a save on its way.
     */
    crowdedOut(starter: ScreenRunStarter, saving: (id: string) => boolean): string | undefined {
      const { group, max } = limitOf(starter);
      const ids = byGroup.get(group);
      if (!ids || ids.size < max) return undefined;
      for (const id of ids) if (!saving(id)) return id;
      throw new ApplicationError(
        "UNAVAILABLE",
        "Too many saves are still going: try again shortly.",
      );
    },
  };
}

/**
 * The runs a starter's limits count together, and those limits on open runs and on saves on their
 * way: a user's own, or every visitor's of one public process.
 */
export function limitOf(starter: ScreenRunStarter): {
  group: string;
  max: number;
  maxSaves: number;
} {
  return "publicVisitor" in starter
    ? {
        group: `public-process:${starter.publicVisitor.processId}`,
        max: MAX_OPEN_SCREEN_RUNS_PER_PUBLIC_PROCESS,
        maxSaves: MAX_PENDING_SAVES_PER_PUBLIC_PROCESS,
      }
    : {
        group: starter.userId,
        max: MAX_OPEN_SCREEN_RUNS_PER_USER,
        maxSaves: MAX_PENDING_SAVES_PER_USER,
      };
}

/**
 * Who started the run, as its subject until an action creates a record: their employee, else their
 * user, else the public visitor.
 */
export function starterSubjectOf(starter: ScreenRunStarter) {
  if ("publicVisitor" in starter) {
    const { visitorId: recordId } = starter.publicVisitor;
    return {
      recordType: "public_visitor",
      recordId,
      subjectEmployeeId: null,
      subjectIsStarter: true,
    };
  }
  const { userId, employeeId } = starter;
  return employeeId
    ? {
        recordType: "employee",
        recordId: employeeId,
        subjectEmployeeId: employeeId,
        subjectIsStarter: true,
      }
    : { recordType: "user", recordId: userId, subjectEmployeeId: null, subjectIsStarter: true };
}
