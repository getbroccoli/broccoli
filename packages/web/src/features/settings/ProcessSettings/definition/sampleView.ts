import { draftViewOf, type DraftView } from "./draftView";
import { readDefinition } from "./processDefinition";

/** Test support: a view of a small onboarding whose form fields stand in for any trigger's. */
export function sampleView(): DraftView {
  const { task, ...step } = {
    kind: "task",
    task: {
      assignee: { kind: "process_role", role: "it" },
      description: null,
      due: { amount: 0, unit: "calendar_days", from: "step_start" },
      resultForm: null,
      askedBy: null,
    },
  };
  const definition = readDefinition({
    subject: { recordType: "employee" },
    trigger: {
      kind: "on_record_date",
      recordType: "employee",
      dateField: "startDate",
      offset: { amount: -5, unit: "business_days" },
      maxDaysLate: 7,
    },
    roles: [{ key: "it", name: "IT", employeeId: "it-holder" }],
    steps: [
      { ...step, key: "check", task: { ...task, title: "Check it" } },
      { ...step, key: "unnamed", after: ["check"], task: { ...task, title: " " } },
    ],
  });
  const recordType = {
    type: "employee",
    label: "Person",
    dateFields: [{ name: "startDate", label: "Start date" }],
    employeeFields: [],
  };
  const yesOrNo = ["Yes", "No"].map((value) => ({ value, label: value }));
  return {
    ...draftViewOf(definition, { recordTypes: [recordType], events: [] }),
    fields: [
      { name: "late", label: "Late?", kind: "choice", options: yesOrNo },
      { name: "leaves", label: "Leaves on", kind: "date", options: [] },
    ],
  };
}
