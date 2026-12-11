import { parseUuid } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";

import type { TaskService } from "../../tasks";
import { processRepository } from "../db";
import { outcomeOf, type ProcessRun } from "../domain";
import type { RunCause } from "./processViews";
import { runOutcomeView } from "./runOutcomeView";
import type { RunEndings } from "./runEndings";

/** Reads how runs read as the causes of record changes; trusted for a record whose history the caller may read. */
export interface RunCauseReader {
  /** How each of these runs reads as a change's cause, by run id: its process's name and its outcome. */
  readRunCauses(runIds: readonly string[]): Promise<Map<string, RunCause>>;
}

export function createRunCauseReader({
  transact,
  tasks,
  runEndings,
}: {
  transact: Transact;
  tasks: TaskService;
  runEndings: RunEndings;
}): RunCauseReader {
  return {
    async readRunCauses(runIds) {
      const ids = runIds.flatMap((runId) => {
        const id = parseUuid(runId);
        return id ? [id] : [];
      });
      if (ids.length === 0) return new Map();
      return transact(async (tx) => {
        const repository = processRepository(tx);
        const runs = await repository.readRunsWithSteps(ids);
        const processOf = new Map(
          (await repository.findProcessesByIds(runs.map(processIdOf))).map((process) => [
            process.id,
            process,
          ]),
        );
        const ruleOf = await runEndings.readOutcomeRules(tx, runs.map(versionIdOf));
        const stepOf = new Map(
          runs.map((run) => [run.id, outcomeOf(ruleOf.get(versionIdOf(run))!, run)]),
        );
        const taskIds = [...stepOf.values()].flatMap((step) => (step?.taskId ? [step.taskId] : []));
        const taskOf = new Map(
          (taskIds.length > 0 ? await tasks.readTasksInTransaction(tx, taskIds) : []).map(
            (task) => [task.id, task],
          ),
        );
        // The change a module makes because of the outcome is written in the transaction that
        // finished the deciding task, so the two share that moment and the run's earlier changes do not.
        const givenAtOf =
          taskIds.length > 0 ? await tasks.readLastChangeAt(tx, taskIds) : new Map<string, Date>();
        return new Map(
          runs.flatMap((run) => {
            const process = processOf.get(run.processId);
            if (!process) return [];
            const rule = ruleOf.get(versionIdOf(run));
            const step = stepOf.get(run.id);
            const task = step?.taskId ? taskOf.get(step.taskId) : undefined;
            const givenAt = step?.taskId ? givenAtOf.get(step.taskId) : undefined;
            const outcome =
              step && rule ? runOutcomeView(step, rule, task, givenAt ?? step.finishedAt!) : null;
            return [[run.id, { processName: process.name, outcome }]];
          }),
        );
      });
    },
  };
}

function processIdOf({ processId }: ProcessRun): string {
  return processId;
}

function versionIdOf({ processVersionId }: ProcessRun): string {
  return processVersionId;
}
