import { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";
import {
  MAX_RESULT_COMMENT_LENGTH,
  type TaskResult,
  type TaskResultForm,
} from "@getbroccoli/sdk/tasks";

/** Buttons sit in the task's header, which has room for three. */
const MAX_BUTTONS = 3;

/** A form as a feature defines it; fills `display` and `commentRequired` when left out. */
export const CHOICE_RESULT_FORM_SCHEMA = z
  .object({
    kind: z.literal("choice"),
    display: z.enum(["buttons", "choices"]).default("buttons"),
    options: z
      .array(
        z.object({
          code: z.string().regex(/^[a-z][a-z0-9_]*$/),
          label: z.string().trim().min(1),
          commentRequired: z.boolean().default(false),
        }),
      )
      .min(2),
  })
  .refine(({ display, options }) => display !== "buttons" || options.length <= MAX_BUTTONS, {
    message: `A form shown as buttons has at most ${MAX_BUTTONS} options.`,
  })
  .refine(({ options }) => new Set(options.map(({ code }) => code)).size === options.length, {
    message: "A form lists each code once.",
  });

const ITEMS_RESULT_FORM_SCHEMA = z.object({ kind: z.literal("items") }).strict();

export const TASK_RESULT_FORM_SCHEMA: z.ZodType<TaskResultForm, unknown> = z.union([
  CHOICE_RESULT_FORM_SCHEMA,
  ITEMS_RESULT_FORM_SCHEMA,
]);

/** A choice task only accepts one result code and its comment. */
export function refuseItemAnswers(items: readonly unknown[] | null | undefined): void {
  if (items == null) return;
  throw refused("result.items", "not_asked", "This task does not ask for a result per item.");
}

/** The item outcomes in people's words. */
const ITEM_RESULT_LABELS: Readonly<Record<string, string>> = {
  approved: "Approved",
  rejected: "Rejected",
  partly_approved: "Partly approved",
};

/**
 * The result a done task keeps: one the form lists, its comment trimmed and null when blank;
 * refuses a result a task without a form, or a missing one a task with a form.
 */
export function acceptResult(
  form: TaskResultForm | null,
  result: TaskResult | null,
): TaskResult | null {
  if (form === null) {
    if (result !== null) {
      throw refused("result", "not_asked", "This task does not ask for a result.");
    }
    return null;
  }
  if (result === null) throw refused("result", "required", "Choose a result for this task.");
  if (form.kind === "items") {
    if (!Object.hasOwn(ITEM_RESULT_LABELS, result.code)) {
      throw refused("result.code", "unknown", "Choose one of this task's results.");
    }
    const comment = result.comment?.trim() || null;
    if (comment !== null && comment.length > MAX_RESULT_COMMENT_LENGTH) {
      throw commentTooLong();
    }
    return { code: result.code, comment };
  }
  const option = form.options.find(({ code }) => code === result.code);
  if (!option) throw refused("result.code", "unknown", "Choose one of this task's results.");
  const comment = result.comment?.trim() || null;
  if (option.commentRequired && comment === null) {
    throw refused("result.comment", "required", "Add a comment to this result.");
  }
  if (comment !== null && comment.length > MAX_RESULT_COMMENT_LENGTH) {
    throw commentTooLong();
  }
  return { code: option.code, comment };
}

/**
 * "Rejected — Over budget.", or "Yes" without a comment: a result as people read it, its code read
 * as the run's outcome when its step decides one, else as the button the assignee pressed.
 */
export function resultText(
  form: TaskResultForm,
  { code, comment }: TaskResult,
  outcomeLabels: ReadonlyMap<string, string>,
): string {
  const label = outcomeLabels.get(code) ?? resultLabel(form, code);
  return comment === null ? label : `${label} — ${comment}`;
}

/** The label of a result: its option's, or an item approval's when the form lists no such option. */
export function resultLabel(form: TaskResultForm, code: string): string {
  const option =
    form.kind === "choice" ? form.options.find((offered) => offered.code === code) : undefined;
  return option?.label ?? ITEM_RESULT_LABELS[code] ?? code;
}

function refused(field: string, code: string, message: string): ApplicationError {
  return new ApplicationError("INVALID_INPUT", message, [{ field, code }]);
}

function commentTooLong(): ApplicationError {
  return refused(
    "result.comment",
    "too_long",
    `A comment has at most ${MAX_RESULT_COMMENT_LENGTH} characters.`,
  );
}
