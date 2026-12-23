import type { SecurityContext } from "../security";
import type { Task } from "./task";

/** Other modules read people's tasks on their records through this. */
export interface Tasks {
  /**
   * The caller's open tasks on these records of one type, by record id, soonest due first; a
   * record with none is missing from the map, and a caller with no employee gets an empty map.
   */
  listMyOpenTasksOnRecords(
    ctx: SecurityContext,
    recordType: string,
    recordIds: readonly string[],
  ): Promise<Map<string, Task[]>>;
  /**
   * Who holds the open task on each of these records of one type, by record id: the one asked
   * first when several people are. Leaves out records the caller may not read, and those with no
   * open task.
   */
  listOpenTaskHolders(
    ctx: SecurityContext,
    recordType: string,
    recordIds: readonly string[],
  ): Promise<Map<string, OpenTaskHolder>>;
}

/** The employee an open task waits for, and since when. */
export interface OpenTaskHolder {
  assigneeEmployeeId: string;
  since: Date;
}
