import { z } from "zod";

import { CHOICE_RESULT_FORM_SCHEMA } from "../../tasks";
import type { AfterEntry, StepAssigneeRule } from "./processDefinition";

/** How many of the steps a step waits for must let it start: every one, or any one. */
export const STEP_JOINS = ["all", "any"] as const;

const offsetSchema = z.object({
  amount: z.number().int(),
  unit: z.enum(["calendar_days", "business_days"]),
});

export const assigneeRuleSchema: z.ZodType<StepAssigneeRule> = z.lazy(() =>
  z.discriminatedUnion("kind", [
    z.object({
      kind: z.enum(["subject", "subjects_manager", "workspace_owner"]),
      otherwise: assigneeRuleSchema.optional(),
    }),
    z.object({
      kind: z.literal("record_employee"),
      field: z.string().min(1),
      otherwise: assigneeRuleSchema.optional(),
    }),
    z.object({
      kind: z.literal("process_role"),
      role: z.string().min(1),
      otherwise: assigneeRuleSchema.optional(),
    }),
  ]),
);

const whenFieldSchema = z.string().trim().min(1);
const whenValuesSchema = z.array(z.string().nullable()).min(1);

const listClauseSchema = z.union([
  z.object({ field: whenFieldSchema, in: whenValuesSchema }).strict(),
  z.object({ field: whenFieldSchema, notIn: whenValuesSchema }).strict(),
]);

const valueClauseSchema = z.union([
  listClauseSchema,
  z.object({ field: whenFieldSchema, withinDays: z.number().int().min(1).max(366) }).strict(),
]);

const formFieldSchema = z
  .object({
    key: z.string().regex(/^\w+$/),
    label: z.string().trim().min(1),
    kind: z.enum(["text", "date", "choice"]),
    required: z.boolean().default(false),
    options: z.array(z.string().trim().min(1)).optional(),
  })
  .refine(({ kind, options }) => kind !== "choice" || (options?.length ?? 0) > 0, {
    path: ["options"],
  });

const triggerSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("on_form"),
    about: z.enum(["person_starting", "chosen_person"]),
    fields: z.array(formFieldSchema),
  }),
  z.object({
    kind: z.literal("on_record_date"),
    recordType: z.string().min(1),
    dateField: z.string().min(1),
    offset: offsetSchema,
    maxDaysLate: z.number().int().min(0),
  }),
  z.discriminatedUnion("run", [
    eventTriggerSchema({
      run: z.literal("in_same_transaction"),
      faultMode: z.literal("rollback_transaction"),
    }),
    // A fault mode is refused rather than dropped: retrying is how an after-commit run handles faults.
    eventTriggerSchema({ run: z.literal("after_commit"), faultMode: z.never().optional() }),
  ]),
]);

function eventTriggerSchema<Shape extends z.ZodRawShape>(runShape: Shape) {
  return z.object({
    kind: z.literal("on_event"),
    event: z.string().min(1),
    when: z.union([listClauseSchema, z.array(listClauseSchema)]).optional(),
    ...runShape,
  });
}

const stepKeySchema = z.string().trim().min(1);

const afterEntrySchema = z.union([
  stepKeySchema.transform((step): AfterEntry => ({ step, when: null })),
  z.object({
    step: stepKeySchema,
    when: z
      .object({ result: z.string().min(1) })
      .nullable()
      .default(null),
    again: z.literal(true).optional(),
  }),
]);

const stepDaySchema = offsetSchema.extend({
  from: z
    .union([z.literal("process_start"), z.object({ recordDate: z.string().min(1) })])
    .optional(),
});

const stepDueDaySchema = offsetSchema.extend({
  from: z.union([z.literal("step_start"), ...stepDaySchema.shape.from.unwrap().options]).optional(),
});

const stepBaseSchema = z.object({
  key: stepKeySchema,
  after: z.array(afterEntrySchema).default([]),
  join: z.enum(STEP_JOINS).default("all"),
  onlyWhen: z.array(valueClauseSchema).optional(),
  startOn: stepDaySchema.optional(),
});

const stepSchema = z.discriminatedUnion("kind", [
  stepBaseSchema.extend({
    kind: z.literal("task"),
    task: z.object({
      assignee: assigneeRuleSchema,
      title: z.string().trim().min(1),
      description: z.string().nullable().default(null),
      due: stepDueDaySchema,
      remindWhenOverdue: z.boolean().optional(),
      resultForm: CHOICE_RESULT_FORM_SCHEMA.nullable().default(null),
      askedBy: z
        .object({ kind: z.literal("event_employee"), field: z.string().trim().min(1) })
        .nullable()
        .default(null),
    }),
  }),
  stepBaseSchema.extend({
    kind: z.literal("action"),
    action: z.object({ name: z.string().min(1), params: z.unknown().default({}) }),
  }),
]);

/** A stored definition's shape, filling what may be left out. */
export const definitionSchema = z.object({
  subject: z.object({ recordType: z.string().min(1) }),
  roles: z
    .array(
      z.object({
        key: z.string().trim().min(1),
        name: z.string().trim().min(1),
        employeeId: z.string().min(1),
      }),
    )
    .optional(),
  trigger: triggerSchema,
  steps: z.array(stepSchema).min(1),
  outcome: z
    .object({ step: stepKeySchema, labels: z.record(z.string(), z.string().min(1)).default({}) })
    .nullable()
    .default(null),
  approval: z
    .object({
      steps: z.array(stepKeySchema).min(1),
      needed: z.union([z.literal("all"), z.number().int().min(1)]),
      approvedBy: z.string().min(1),
    })
    .nullable()
    .optional(),
});
