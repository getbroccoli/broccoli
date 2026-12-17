import type { z } from "zod";

import type { Tx } from "../db";
import type { SecurityContext } from "../security";
import type { MenuIcon } from "./menuIcons";

/** The left menu's section where a page's menu entry shows. */
export type AppMenuSection = "MAIN" | "MANAGEMENT";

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
  /** Its menu entry, only on a page whose path has no params; entries show by section, then by position, then path. */
  menu?: {
    label: string;
    position: number;
    icon?: MenuIcon;
    /** The left menu's section: MAIN by default; MANAGEMENT needs requiresProfile. */
    section?: AppMenuSection;
    /**
     * The name of one of the module's own profiles, such as `"HR"` for `<module id>.HR`; only its
     * holders see the entry. The start refuses one the module does not declare.
     */
    requiresProfile?: string;
  };
  /**
   * The params that address a record, by name: the record's id, or the value of `field`, a
   * filterable text field of its record type. A param without an entry is plain text.
   */
  params?: Readonly<Record<string, { recordType: string; field?: string }>>;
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
}
