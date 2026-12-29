import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { Orm } from "@getbroccoli/sdk/db";
import type { JobQueue, Jobs } from "@getbroccoli/sdk/jobs";
import type { RecordTypeRegistry } from "@getbroccoli/sdk/records";
import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import { createLogger } from "../../src/core/logger";
import { createNotifications } from "../../src/core/notifications";
import { taskEmailTemplates, taskRecordType } from "../../src/core/tasks";
import { createNotificationPeopleAdapter, employeeRecordType } from "../../src/modules/employees";
import { fakeMail, type FakeMail } from "./fakeMail";
import { processesManifest, processService, transactWithProcesses } from "./processService";
import { companyService, mailSettings } from "./services";
import { SYSTEM } from "./testSecurityContext";

/** Real notification processes with a collecting queue, or the server's queue for an end-to-end test. */
export function notificationFlow(
  orm: Orm,
  {
    today,
    mail = fakeMail(),
    mailSettings: settings = {},
    jobs: suppliedJobs,
    emailTemplates,
    recordTypes = { employee: employeeRecordType(orm), task: taskRecordType(orm) },
  }: {
    today: () => CalendarDate;
    mail?: FakeMail;
    mailSettings?: Omit<NonNullable<Parameters<typeof mailSettings>[1]>, "mail">;
    jobs?: JobQueue;
    recordTypes?: RecordTypeRegistry;
    emailTemplates?: Parameters<typeof createNotifications>[0]["emailTemplates"];
  },
) {
  const queued: QueuedNotificationJob[] = [];
  const jobs: JobQueue = suppliedJobs ?? {
    send: (_tx, name, payload) => {
      if (name !== "processes.startRunsAfterCommit" && name !== "notifications.send") {
        throw new Error(`Unexpected job: ${name}`);
      }
      queued.push({ name, payload } as QueuedNotificationJob);
      return Promise.resolve();
    },
  };
  const logger = createLogger("silent");
  const mailChoice = mailSettings(orm, { ...settings, mail });
  const people = createNotificationPeopleAdapter({ orm, profiles: PERMISSION_PROFILES });
  const notifications = createNotifications({
    jobs,
    logger,
    recordTypes,
    emailTemplates:
      emailTemplates ??
      taskEmailTemplates({
        orm,
        readEmployeeNames: people.readEmployeeNames,
        readOutcomeLabels: (db, taskId) => processes.readOutcomeLabels(db, taskId),
        readRecipientSecurity: (employeeId) => people.readRecipientSecurity(employeeId),
        readTaskDecisionItems: (...args) => processes.readTaskDecisionItems(...args),
      }),
    people,
    readMailer: () => mailChoice.readMailer(SYSTEM),
    readCompanyName: async () => (await companyService(orm).readStoredCompany(SYSTEM)).name ?? "",
  });
  const actions = notifications.actions;
  const transact = transactWithProcesses(orm, { today, jobs, actions, recordTypes });
  const processes = processService(orm, {
    today,
    transact,
    jobs,
    actions,
    recordTypes,
    notifyDecidedForAssignee: async (tx, { taskId, assigneeEmployeeId, deciderEmployeeId }) => {
      await notifications.trusted(tx).notify({
        recipientEmployeeId: assigneeEmployeeId,
        byEmployeeId: deciderEmployeeId,
        emailTemplateKey: "tasks.task_decided_for",
        record: { recordType: "task", recordId: taskId },
        key: `task_decided_for:${taskId}`,
      });
    },
  });
  const startJob = processesManifest(processes, orm).jobs!["processes.startRunsAfterCommit"]!;
  const sendJob = notifications.jobs["notifications.send"]!;
  return {
    notifications,
    transact,
    queuedJobs: queued,
    mail,
    processes,
    sendJob,
    async deliver(): Promise<Jobs["notifications.send"][]> {
      const sent: Jobs["notifications.send"][] = [];
      while (queued.length > 0) {
        const job = queued.shift()!;
        if (job.name === "processes.startRunsAfterCommit") {
          await startJob.run(job.payload);
        } else {
          sent.push(job.payload);
          await sendJob.run(job.payload);
        }
      }
      return sent;
    },
  };
}

type QueuedNotificationJob = {
  [Name in "processes.startRunsAfterCommit" | "notifications.send"]: {
    name: Name;
    payload: Jobs[Name];
  };
}["processes.startRunsAfterCommit" | "notifications.send"];
