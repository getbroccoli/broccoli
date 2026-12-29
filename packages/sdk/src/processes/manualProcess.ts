import type { MenuIcon } from "../module/menuIcons";

/**
 * A process a person starts themselves, declared by its module's code and checked when Broccoli
 * starts; its steps show that person pages.
 */
export interface ManualProcessDeclaration {
  /** Unique within its module, such as `dispatch`; its link is `/apps/<module id>/<key>`. */
  key: string;
  trigger: ManualTrigger;
  /**
   * The record type a link may name as the run's subject, readable by whoever opens it; left out, a
   * link naming a record is not found. Without a record, the run is about whoever starts it.
   */
  subject?: { recordType: string };
  /**
   * The first step shows when the process opens; after a result, the step whose `after` names it
   * shows, in any order of declaration, and a result no step follows ends the run.
   */
  steps: readonly (PageStepDeclaration | ActionStepDeclaration)[];
}

/**
 * A process its module declares that starts on an event, one run per record the event is about,
 * stored from its start; nobody runs it, so each of its page steps names an assignee, who gets it
 * as a task.
 */
export interface EventProcessDeclaration {
  /** Unique within its module, among its manual processes too. */
  key: string;
  /** The event that starts each run. */
  trigger: EventProcessTrigger;
  /** The record type the event is about, which each run is about. */
  subject: { recordType: string };
  /**
   * The first step starts each run: action steps first run as Broccoli, then the first page step
   * opens as a task, or the run ends.
   */
  steps: readonly (PageStepDeclaration | ActionStepDeclaration)[];
}

/**
 * Starts a run, in the transaction that published the event, for each record of a registered
 * triggering event, only for a payload whose `field` holds a value of `in`, or none of `notIn`; a
 * list field matches `in` when any of its values is listed, and `notIn` when none is.
 */
export interface EventProcessTrigger {
  kind: "on_event";
  /** A triggering event a module registered. */
  event: string;
  /** Only events whose payload field holds one of `in`, or none of `notIn`, never both; a missing field is null. */
  when?: { field: string } & ({ in: (string | null)[] } | { notIn: (string | null)[] });
  /** How its pages show to their assignees; left out, `with_navigation`. */
  layout?: ManualLayout;
}

/** A process a module declares: one a person starts, or one an event starts. */
export type ProcessDeclaration = ManualProcessDeclaration | EventProcessDeclaration;

/**
 * Who a page step's task goes to, and who covers when there is no one: the run's subject, their
 * manager, the workspace owner, or the employee in one of the run's record's employee fields.
 */
export type AssigneeRule = (
  | { kind: "subject" | "subjects_manager" | "workspace_owner" }
  | { kind: "record_employee"; field: string }
) & { otherwise?: AssigneeRule };

/**
 * What an event that may start a process means to processes, registered by the module that
 * publishes it: the record type it is about, the ids of those records in its payload (one run per
 * record), and the payload a run keeps for its own record.
 */
export interface TriggeringEventRegistration {
  /** What happened, as admins choose it when they build a process; left out, they cannot choose it. */
  label?: string;
  /** The payload fields admins may use in conditions and texts, by name. */
  fields?: readonly TriggeringEventField[];
  /** The record type of its records, or `from_event` when each payload names it in `recordTypeField`. */
  recordType: string;
  /** The payload field naming each record's type, with `recordType` `from_event`. */
  recordTypeField?: string;
  /** The ids of the records the event is about, one run each. */
  recordIds(payload: unknown): readonly string[];
  /** The payload as it concerns one of its records, which that record's run keeps. */
  payloadFor(payload: unknown, recordId: string): unknown;
}

/** One payload field of an event, as admins see it when they build a process. */
export interface TriggeringEventField {
  name: string;
  label: string;
  /** Every value it holds, when they are few; left out, admins type the value. */
  options?: readonly { value: string; label: string }[];
}

/**
 * Who may start a manual process and where: signed-in people inside the app, from its menu entry
 * or link, and anyone at its public link.
 */
export interface ManualTrigger {
  kind: "manual";
  visibility: readonly ManualVisibility[];
  /** How its pages show to signed-in people; left out, `with_navigation`. */
  layout?: ManualLayout;
  /** Its entry in the app menu, ordered by position; left out, only its link opens it. */
  menu?: { label: string; position: number; icon?: MenuIcon };
  /**
   * The sites that may show its public link in a frame, as HTTPS origins such as
   * `https://acme.example`; left out, none.
   */
  embedFrom?: readonly string[];
  /** Lower request limits for its public link than Broccoli's; left out, Broccoli's. */
  publicLimits?: { requestsPerAddressPerMinute?: number; requestsPerProcessPerMinute?: number };
}

/**
 * Where a manual process runs: `in_app` for signed-in people inside the app, `public` for anyone at
 * its link `/f/<module id>/<key>`, without signing in.
 */
export type ManualVisibility = "in_app" | "public";

/**
 * `with_navigation` shows a manual process's pages with the app menu; `full_screen` shows them
 * without the app menu, in the full-screen frame: the company's logo and name and a link back to the app.
 */
export type ManualLayout = "with_navigation" | "full_screen";

/**
 * A step that shows one of its module's pages and completes with the result given on it; the
 * server then shows the step that result leads to. Without an assignee, the page shows at once to
 * the person running the run; with one, it goes to that person as a task.
 */
export interface PageStepDeclaration {
  key: string;
  kind: "page";
  /** The id of a page its module declares. */
  page: string;
  /**
   * The steps whose results show it, any one entry sufficing, as a run shows one page at a time.
   * An entry may name a later step, looping back; the first step shows when the run opens anyway.
   */
  after?: readonly PageStepAfter[];
  /** The result codes its page's buttons and lists may give; one no step follows ends the run. */
  results?: readonly string[];
  /** The values its result returns: by name, the page state path a list's selection or a form's field writes, such as `{ jobId: "/selected/jobId" }`. */
  values?: Readonly<Record<string, string>>;
  /** Who gets the page as a task, such as the driver in the job's `driver` field; left out, the person running the run. */
  assignee?: AssigneeRule;
}

/**
 * A step in which Broccoli changes records itself, by running an action a module registered; the
 * first one a run reaches stores the run. Each param is a literal, a value an earlier step
 * returned (`{ "$step": "<step>.values.<name>" }`) or the run's subject (`{ "$run": "subject" }`).
 */
export interface ActionStepDeclaration {
  key: string;
  kind: "action";
  /** As a page step's; an action gives no result, so a step following it names it alone. */
  after?: readonly PageStepAfter[];
  action: { name: string; params: Readonly<Record<string, unknown>> };
}

/** A step whose result shows the step: by key for any of its results, or with `when` for one. */
export type PageStepAfter = string | { step: string; when?: { result: string } };

/** A screen a page step shows: a spec over the page catalog, checked when Broccoli starts. */
export interface PageDeclaration {
  /** Unique within its module, such as `board`. */
  id: string;
  title: string;
  /** The page catalog versions the spec was written for, such as `^0.1.0`. */
  catalog: string;
  /** A flat spec: `root` and `elements`, each element a catalog component with its props and children. */
  spec: unknown;
}
