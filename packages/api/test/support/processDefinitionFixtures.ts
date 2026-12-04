import type { TaskStep } from "../../src/core/processes/domain";

export function welcomeDefinition(resultForm: unknown = null) {
  return {
    outcome: null,
    subject: { recordType: "employee" },
    trigger: {
      kind: "on_record_date",
      recordType: "employee",
      dateField: "startDate",
      offset: { amount: 0, unit: "calendar_days" },
      maxDaysLate: 7,
    },
    steps: [
      {
        key: "welcome_one_to_one",
        kind: "task",
        after: [] as string[],
        join: "all",
        task: {
          askedBy: null,
          assignee: { kind: "subjects_manager", otherwise: { kind: "workspace_owner" } },
          title: "Have a welcome 1:1 with {firstName}",
          description: "Welcome the new person.",
          resultForm,
          due: { amount: 0, unit: "calendar_days" },
        },
      },
      {
        key: "coffee_calls",
        kind: "task",
        after: [] as string[],
        join: "all",
        task: {
          askedBy: null,
          assignee: { kind: "subject" },
          title: "Have coffee calls with 3 colleagues",
          description: "Meet the team.",
          resultForm: null,
          due: { amount: 5, unit: "business_days" },
        },
      },
    ],
  };
}

export function taskStep(key: string, after: TaskStep["after"] = []): TaskStep {
  return {
    key,
    kind: "task",
    after,
    join: "all",
    task: {
      assignee: { kind: "subject" },
      title: key,
      description: null,
      due: { amount: 0, unit: "calendar_days" },
      resultForm: null,
    },
  };
}
