import type { z } from "zod";

import type { Tx } from "../db";
import type { SecurityContext } from "../security";
import type { MenuIcon } from "./menuIcons";

/**
 * A page a module shows in the main layout at its own address, with an optional menu entry and no
 * process: a spec over the page catalog, checked when Broccoli starts.
 */
export interface AppPageDeclaration {
  /**
   * The address, unique in the installation: 1 to 5 segments after `/`, each static (`assets`,
   * lowercase letters, digits and dashes) or a param (`:asset`); the first static, no trailing slash.
   */
  path: string;
  /** Where the page shows: `app`, the main layout with its menu. */
  frame: "app";
  /**
   * Its menu entry, only on a page whose path has no params. The left menu orders app page entries
   * by position, then path, and keeps an entry active on the pages its page's tabs open.
   */
  menu?: {
    label: string;
    position: number;
    icon?: MenuIcon;
    /**
     * @deprecated The left menu has one list, so leave it out. MANAGEMENT still needs
     * requiresProfile, and its entry shows among the others to the same people.
     */
    section?: "MAIN" | "MANAGEMENT";
    /**
     * The name of one of the module's own profiles, such as `"HR"` for `<module id>.HR`; only its
     * holders, Admins and Owners see the entry. The start refuses one the module does not declare.
     */
    requiresProfile?: string;
  };
  /**
   * The params that address a record, by name: the record's id, or the value of `field`, a
   * filterable text field of its record type. A param without an entry is plain text. With `many`,
   * the param lists up to 100 records by id, comma-separated, such as a list's ticked rows; the
   * page opens only when the viewer reads every one.
   */
  params?: Readonly<Record<string, { recordType: string; field?: string; many?: boolean }>>;
  /**
   * Another page of the module, without params, that opens in this one's place while `when` is true
   * for the viewer, such as a setup nobody has finished. `when` runs each time the page is read and
   * writes nothing.
   */
  opensFirst?: { page: string; when(ctx: SecurityContext): Promise<boolean> };
  /** The page catalog versions the spec was written for, such as `^0.1.5`. */
  catalog: string;
  /** A flat spec: `root` and `elements`, each element a catalog component with its props, children and slots. */
  spec: unknown;
}

/** What a page action returns to the page: at most 20 keys, each a text of at most 200 characters, a number, a boolean or null. */
export type PageActionResult = Readonly<Record<string, string | number | boolean | null>>;

/** An action a module's app pages call, named `<module id>.<name>`: the schema its values must match, and what it does. */
export interface PageActionRegistration<Params> {
  params: z.ZodType<Params>;
  /**
   * Runs as `ctx`, the person who pressed the button, so it checks their rights itself, in one
   * transaction: writes in `tx` and jobs queued in it only, never outside I/O. Throwing rolls the
   * transaction back; an `ApplicationError` with code `NOT_FOUND`, `CONFLICT` or `INVALID_INPUT`
   * shows its message on the page.
   */
  run(ctx: SecurityContext, tx: Tx, params: Params): Promise<void | PageActionResult>;
  /**
   * Runs only while the record whose id is in param `recordIdParam` holds one of `values` in its
   * field `field`, as the caller reads it: Broccoli refuses another call with CONFLICT before
   * `run`, and one naming a record the caller cannot read with NOT_FOUND. Give the page's Button
   * the same `shownWhen`, so it shows only while the call can run.
   */
  shownWhen?: PageActionShownWhen;
}

/** The record state a page action runs in: one of `values` in the record's field `field`. */
export interface PageActionShownWhen {
  /** The record's type, such as `acme.example.Item`. */
  recordType: string;
  /** The action's param that holds the record's id, such as `itemId`. */
  recordIdParam: string;
  /** The field whose value decides, such as `status`. */
  field: string;
  /** The values the action runs for, such as option ids. */
  values: readonly string[];
}
