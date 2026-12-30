import { z } from "zod";
import type { AgentScope } from "@getbroccoli/sdk/agents";
import { LABEL_COLOURS } from "@getbroccoli/sdk/records";

import type { AGENT_PUBLISH_SCOPE } from "../../../core/agentAccess";
import { AGENT_TASK_CARD_MODES } from "../app";

/** The tools offered to a person's own agent: names, descriptions and the shapes of their answers. */

/** Longer than any name or email a person searches for. */
const MAX_SEARCH_LENGTH = 100;
/** As long as a task result's comment. */
const MAX_COMMENT_LENGTH = 2_000;

/** The area a token must reach to call a tool; a module's tools have its module id. */
export type AgentToolArea = string;

/** A tool's scope and the area a token must reach to call it; a tool without an area fails type-checking. */
export interface AgentToolDefinition {
  scope: AgentScope | typeof AGENT_PUBLISH_SCOPE;
  area: AgentToolArea;
}

/** The area of a tool that needs none, so any token reaches it. */
export const ALWAYS_REACHABLE = "always";

/** The area of a tool no token reaches, such as deciding an approval or running any operation. */
export const NEVER_WITH_TOKEN = "never_with_token";

/** Each built-in tool an agent may call, with the scope its token must hold and the area it reaches. */
export const MCP_AGENT_TOOLS = {
  who_am_i: { scope: "broccoli:read", area: ALWAYS_REACHABLE },
  sandbox_module_guide: { scope: "broccoli:read", area: ALWAYS_REACHABLE },
  find_people: { scope: "broccoli:read", area: "employees" },
  list_labels: { scope: "broccoli:read", area: ALWAYS_REACHABLE },
  list_module_options: { scope: "broccoli:read", area: "moduleOptions" },
  update_module_options: { scope: "broccoli:write", area: "moduleOptions" },
  list_my_tasks: { scope: "broccoli:read", area: "tasks" },
  show_approval: { scope: "broccoli:write", area: NEVER_WITH_TOKEN },
  decide_approval: { scope: "broccoli:write", area: NEVER_WITH_TOKEN },
  find_operations: { scope: "broccoli:read", area: NEVER_WITH_TOKEN },
  run_read: { scope: "broccoli:read", area: NEVER_WITH_TOKEN },
  run_write: { scope: "broccoli:write", area: NEVER_WITH_TOKEN },
} satisfies Record<string, AgentToolDefinition>;

/** Where the approval card lives among the MCP server's resources. */
export const APPROVAL_CARD_URI = "ui://broccoli/approval-card";

/** The MCP Apps type of a card a chat app shows. */
export const MCP_APP_MIME_TYPE = "text/html;profile=mcp-app";

const AGENT_TASK = z.object({
  taskId: z.string(),
  decidable: z.boolean().describe("Whether the person can decide it using the card's buttons."),
  cardMode: z
    .enum(AGENT_TASK_CARD_MODES)
    .describe(
      "DECIDE_WITH_CARD_BUTTONS: use show_approval. DECIDE_THROUGH_LINK: give the person the link to decide each item in Broccoli. NOTHING_TO_DECIDE: nothing for the person to decide.",
    ),
  title: z.string(),
  description: z.string().nullable(),
  dueOn: z.string().nullable(),
  status: z.enum(["TO_DO", "DONE", "CANCELLED"]),
  askedBy: z.string().nullable(),
  assignee: z.string().nullable(),
  link: z.string(),
  result: z.object({ label: z.string(), comment: z.string().nullable() }).nullable(),
  cancelReason: z.string().nullable(),
});

const PERSON = z.object({
  id: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string().nullable(),
  jobTitle: z.string().nullable(),
});

/** Longer than any module id. */
const MAX_MODULE_ID_LENGTH = 100;
/** A module declares at most 20 options, each keyed in at most 40 characters and holding at most 200. */
const MAX_OPTIONS = 20;
const MAX_OPTION_KEY_LENGTH = 40;
const MAX_OPTION_TEXT_LENGTH = 200;

const MODULE_OPTION_SHARED = {
  key: z.string(),
  label: z.string(),
  description: z.string().nullable(),
};

const MODULE_OPTIONS = z.object({
  moduleId: z.string(),
  label: z.string(),
  options: z.array(
    z.discriminatedUnion("kind", [
      z.object({
        ...MODULE_OPTION_SHARED,
        kind: z.literal("text"),
        value: z.string(),
        defaultValue: z.string(),
        pattern: z.string().nullable().describe("A regular expression the whole value matches."),
        maxLength: z.number(),
      }),
      z.object({
        ...MODULE_OPTION_SHARED,
        kind: z.literal("integer"),
        value: z.number(),
        defaultValue: z.number(),
        min: z.number().nullable(),
        max: z.number().nullable(),
      }),
    ]),
  ),
});

export const WHO_AM_I = {
  title: "Who am I",
  description:
    "The person you act for in Broccoli: their email, permission profiles, employee record, manager, and today's date in the UK.",
  outputSchema: {
    email: z.string(),
    permissionProfiles: z.array(z.string()),
    employee: PERSON.nullable(),
    manager: PERSON.nullable(),
    today: z.string(),
  },
  annotations: { readOnlyHint: true },
};

export const SANDBOX_MODULE_GUIDE = {
  title: "Module guide",
  description:
    "The start of the guide to building, debugging, testing and packing a Broccoli module, as Markdown: the SDK versions this Broccoli runs, the workflow, and the address of the whole guide to download and read before building.",
  outputSchema: { guide: z.string() },
  annotations: { readOnlyHint: true },
};

export const FIND_PEOPLE = {
  title: "Find people",
  description:
    "People in the company the person may see, sorted by name, 25 at a time. Search by name or email; pass nextCursor as after for the next page.",
  inputSchema: {
    search: z.string().max(MAX_SEARCH_LENGTH).optional(),
    after: z.string().optional(),
  },
  outputSchema: { people: z.array(PERSON), nextCursor: z.string().nullable() },
  annotations: { readOnlyHint: true },
};

export const LIST_LABELS = {
  title: "List labels",
  description:
    "Active labels shared across record types, by name. To update a committed record, read its current labels first and pass the complete desired set in labelIds to the module tool, including any archived labels you want to keep.",
  outputSchema: {
    labels: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        colour: z.enum(LABEL_COLOURS),
        description: z.string().nullable(),
      }),
    ),
  },
  annotations: { readOnlyHint: true },
};

export const LIST_MODULE_OPTIONS = {
  title: "List module settings",
  description:
    "The modules whose settings the person may change in Broccoli's Settings, such as an issue tracker's key prefix, each option with its current value, default and rules.",
  outputSchema: { modules: z.array(MODULE_OPTIONS) },
  annotations: { readOnlyHint: true },
};

export const UPDATE_MODULE_OPTIONS = {
  title: "Change module settings",
  description:
    "Changes some of a module's settings, as list_module_options lists them. Pass only the options that change, by key: text as a string, a whole number as a number. The module may refuse with a reason to tell the person.",
  inputSchema: {
    moduleId: z.string().max(MAX_MODULE_ID_LENGTH),
    values: z
      .record(
        z.string().max(MAX_OPTION_KEY_LENGTH),
        z.union([z.string().max(MAX_OPTION_TEXT_LENGTH), z.number()]),
      )
      .refine((values) => Object.keys(values).length <= MAX_OPTIONS, {
        message: `At most ${MAX_OPTIONS} options.`,
      }),
  },
  outputSchema: MODULE_OPTIONS.shape,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
};

export const LIST_MY_TASKS = {
  title: "List my tasks",
  description:
    "The person's tasks: what needs them, what waits on others, and what was resolved recently, each with its link in Broccoli. Its cardMode says how the person decides it.",
  outputSchema: {
    needsYou: z.array(AGENT_TASK),
    waitingOnOthers: z.array(AGENT_TASK),
    resolvedRecently: z.array(AGENT_TASK),
    reason: z.string().nullable(),
  },
  annotations: { readOnlyHint: true },
};

export const SHOW_APPROVAL = {
  title: "Show an approval",
  description:
    "Shows the person a card for one of their open tasks to decide. Choice tasks have buttons the person can press. Item approvals have a link to decide in Broccoli. Give the person the link.",
  inputSchema: { taskId: z.string().describe("The ID of the person's open approval task.") },
  outputSchema: {
    taskId: z.string(),
    title: z.string(),
    description: z.string().nullable(),
    askedBy: z.string().nullable(),
    dueOn: z.string().nullable(),
    options: z.array(
      z.object({ code: z.string(), label: z.string(), commentRequired: z.boolean() }),
    ),
    link: z.string(),
  },
  annotations: { readOnlyHint: true },
  _meta: { ui: { resourceUri: APPROVAL_CARD_URI } },
};

export const DECIDE_APPROVAL = {
  title: "Decide an approval",
  description:
    "Only the approval card calls this, when the person presses its button; it needs the card's token.",
  inputSchema: {
    taskId: z.string(),
    cardToken: z.string(),
    resultCode: z.string(),
    comment: z.string().max(MAX_COMMENT_LENGTH).optional(),
  },
  outputSchema: {
    taskId: z.string(),
    status: z.enum(["DONE"]),
    result: z.object({ label: z.string(), comment: z.string().nullable() }),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  _meta: { ui: { visibility: ["app"] } },
};
