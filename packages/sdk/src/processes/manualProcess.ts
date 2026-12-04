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

/** Who may start a manual process and where: signed-in people inside the app, from its menu entry or link. */
export interface ManualTrigger {
  kind: "manual";
  visibility: readonly ManualVisibility[];
  /** How its pages show to signed-in people; left out, `with_navigation`. */
  layout?: ManualLayout;
  /** Its entry in the app menu, ordered by position; left out, only its link opens it. */
  menu?: { label: string; position: number };
}

/** Where a manual process runs: `in_app` for signed-in people inside the app. */
export type ManualVisibility = "in_app";

/**
 * `with_navigation` shows a manual process's pages with the app menu; `full_screen` shows them
 * without the app menu, in the full-screen frame: the company's logo and name and a link back to the app.
 */
export type ManualLayout = "with_navigation" | "full_screen";

/**
 * A step that shows the person running the run one of its module's pages and completes with the
 * result they give it; the server then shows the step that result leads to.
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
