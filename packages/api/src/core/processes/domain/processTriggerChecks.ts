import { MENU_ICONS } from "@getbroccoli/sdk/module";
import type {
  AssigneeRule,
  EventProcessDeclaration,
  EventProcessTrigger,
  ManualLayout,
  ManualTrigger,
  ProcessDeclaration,
} from "@getbroccoli/sdk/processes";

import { fieldsOfRule } from "./assigneeRule";
import { assigneeRuleSchema } from "./definitionSchema";
import type { TriggeringEvents } from "./eventTrigger";
import { publicLinkProblem } from "./publicProcesses";

// Startup's checks of what starts a module process and who its pages go to.

/** Why the process's trigger cannot start it: a manual trigger's layout or menu, or an event's. */
export function triggerProblem(
  process: ProcessDeclaration,
  triggeringEvents: TriggeringEvents,
): string | null {
  return isEventProcess(process)
    ? eventTriggerProblem(process.trigger, process.subject, triggeringEvents)
    : manualTriggerProblem(process.trigger);
}

/** Every layout, so a new one in the SDK fails to compile until startup accepts it. */
const LAYOUTS = { with_navigation: true, full_screen: true } satisfies Record<ManualLayout, true>;

/** The menu position range GraphQL's `Int` carries. */
const MIN_POSITION = -(2 ** 31);
const MAX_POSITION = 2 ** 31 - 1;

function isEventProcess(process: ProcessDeclaration): process is EventProcessDeclaration {
  return process.trigger.kind === "on_event";
}

function manualTriggerProblem(trigger: ManualTrigger): string | null {
  const linkProblem = publicLinkProblem(trigger);
  if (linkProblem) return linkProblem;
  if (trigger.layout !== undefined && !Object.hasOwn(LAYOUTS, trigger.layout)) {
    return `has layout ${trigger.layout}, which is not ${Object.keys(LAYOUTS).join(" or ")}`;
  }
  // Its menu label is the stored process's name, which a run's first save needs.
  return menuProblem(trigger.menu);
}

/** Why a menu entry cannot show: its label, position or icon falls outside the supported values. */
export function menuProblem(
  menu: { label: string; position?: number; icon?: unknown } | undefined,
): string | null {
  if (menu && menu.label.trim() === "") return "has a blank menu label";
  const position = menu?.position;
  if (position !== undefined && !isMenuPosition(position)) {
    return `has menu position ${position}, which is not a whole number from ${MIN_POSITION} to ${MAX_POSITION}`;
  }
  const icon = menu?.icon;
  if (icon === undefined) return null;
  if (typeof icon !== "string") return "menu icon must be text";
  if (!MENU_ICONS.some((known) => known === icon)) {
    return `menu icon "${icon}" is not one of: ${MENU_ICONS.join(", ")}`;
  }
  return null;
}

/** Why the event cannot start a run about the subject: not a triggering event, or about another record type. */
function eventTriggerProblem(
  trigger: EventProcessTrigger,
  subject: { recordType: string },
  triggeringEvents: TriggeringEvents,
): string | null {
  if (!Object.hasOwn(triggeringEvents, trigger.event)) {
    return `starts on event ${trigger.event}, which cannot trigger a process`;
  }
  const { recordType } = triggeringEvents[trigger.event]!;
  if (recordType !== subject.recordType) {
    return `names subject record type ${subject.recordType}, but event ${trigger.event} is about ${recordType}`;
  }
  if (trigger.layout !== undefined && !Object.hasOwn(LAYOUTS, trigger.layout)) {
    return `has layout ${trigger.layout}, which is not ${Object.keys(LAYOUTS).join(" or ")}`;
  }
  const { when } = trigger;
  // A declaration from JavaScript can give both lists, or neither, which matching would misread.
  if (when && "in" in when === "notIn" in when) {
    return `filters field ${when.field} with ${"in" in when ? "both in and notIn" : "neither in nor notIn"}; give one`;
  }
  const operator = when && ("in" in when ? "in" : "notIn");
  if (when && operator && !isListOfTextOrNull((when as Record<string, unknown>)[operator])) {
    return `filters field ${when.field} with ${operator} that is not a list of strings or nulls; give one`;
  }
  return null;
}

/**
 * Why a page step's assignee cannot name anyone: none on a process started on an event, which
 * nobody runs, or a record's employee field its subject's record type does not list.
 */
export function assigneeProblem(
  assignee: AssigneeRule | undefined,
  triggerKind: ProcessDeclaration["trigger"]["kind"],
  subject: { recordType: string } | undefined,
  {
    employeeFieldsOf,
    takesCustomFields,
  }: {
    employeeFieldsOf: (recordType: string) => readonly string[];
    takesCustomFields: (recordType: string) => boolean;
  },
): string | null {
  if (!assignee) {
    return triggerKind === "on_event"
      ? "needs an assignee, as a process started on an event has nobody running it"
      : null;
  }
  if (!assigneeRuleSchema.safeParse(assignee).success) {
    return "has an assignee rule the engine does not know";
  }
  const fields = fieldsOfRule(assignee);
  if (fields.length === 0) return null;
  if (!subject) return "assigns to a record's field, but the process names no subject record type";
  const listed = employeeFieldsOf(subject.recordType);
  // A dotted field is a custom person field, which load checks once the fields are known.
  const acceptsCustomField = (field: string) =>
    takesCustomFields(subject.recordType) && field.includes(".");
  const unlisted = fields.find((field) => !listed.includes(field) && !acceptsCustomField(field));
  return unlisted === undefined
    ? null
    : `assigns to field ${unlisted}, which ${subject.recordType} does not list as an employee field`;
}

function isMenuPosition(position: number): boolean {
  return Number.isInteger(position) && position >= MIN_POSITION && position <= MAX_POSITION;
}

function isListOfTextOrNull(operand: unknown): boolean {
  return (
    Array.isArray(operand) && operand.every((each) => each === null || typeof each === "string")
  );
}
