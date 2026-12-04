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
  /** The first step shows when the process opens. */
  steps: readonly PageStepDeclaration[];
}

/** Who may start a manual process and where: signed-in people inside the app, from its menu entry or link. */
export interface ManualTrigger {
  kind: "manual";
  visibility: readonly ManualVisibility[];
  /** Its entry in the app menu, ordered by position; left out, only its link opens it. */
  menu?: { label: string; position: number };
}

/** Where a manual process runs: `in_app` for signed-in people inside the app. */
export type ManualVisibility = "in_app";

/** A step that shows the person running the run one of its module's pages. */
export interface PageStepDeclaration {
  key: string;
  kind: "page";
  /** The id of a page its module declares. */
  page: string;
}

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
