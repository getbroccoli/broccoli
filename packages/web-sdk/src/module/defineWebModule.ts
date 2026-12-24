import type { Icon } from "@phosphor-icons/react";
import type { LinkProps, RouteComponent, SearchMiddleware } from "@tanstack/react-router";

// eslint-disable-next-line broccoliImports/import-rules -- the package's own metadata, outside its source folders.
import packageJson from "../../package.json" with { type: "json" };
import type { AgentPart } from "../agents";
import type {
  PersonCachePart,
  PersonHistoryPart,
  PersonRemovalPart,
  PersonTabPart,
} from "../people";
import type { HistoryCausesPart } from "../records";
import type { SetupPart } from "../setup";
import type { ApprovalPreviewPart } from "../tasks";
import type { EmploymentTermsPart, TermsSettingsPart } from "../terms";
import type { TodayCardsPart } from "../today";

/**
 * Types a web module's definition, which the app's module list adds to the app's extension points
 * and router; its pages keep their literal paths, so links to them stay typed.
 */
export function defineWebModule<const TPages extends readonly WebModulePage[] = []>(
  definition: WebModuleDefinition<TPages>,
): WebModuleDefinition<TPages> {
  return definition;
}

/**
 * A module's web part: what it adds to the app, by extension point, and its pages. A definition typed
 * with pages must carry them, since the app types its links from that type.
 */
export type WebModuleDefinition<
  TPages extends readonly WebModulePage[] = readonly WebModulePage[],
> = WebModuleBasics &
  ([] extends TPages ? Partial<WebModulePages<TPages>> : WebModulePages<TPages>);

/** This web SDK's version, which a module's `webSdkRange` must include. */
export const WEB_SDK_VERSION: string = packageJson.version;

/** What every module's definition says. */
export interface WebModuleBasics {
  /** The server module's id, as `enabledModules` names it. */
  id: string;
  /** The web SDK versions the module was built for, from its package.json `broccoli.webSdk`. */
  webSdkRange: string;
  parts: WebModuleParts;
  /** The module's Apollo cache settings, from its codegen; the app adds them to its own. */
  cache?: WebModuleCache;
}

/** A module's Apollo cache settings, generated from the core schema with its own. */
export interface WebModuleCache {
  /** Each abstract type's member types. */
  possibleTypes: Record<string, readonly string[]>;
  /** The id-less namespace types to merge. */
  typePolicies: Record<string, { merge: true }>;
  /** The connection types, whose edges the cache reads without evicted nodes. */
  connectionTypes: readonly string[];
}

/** A module definition's pages. */
export interface WebModulePages<TPages extends readonly WebModulePage[]> {
  /** Pages the app mounts under their frames; each answers "not found" while the module is off. */
  pages: TPages;
}

/**
 * Where a page mounts: in the app shell, in Settings, or at `/setup/…` beside setup's steps, with no
 * layout around it; a setup page needs the module's setup part, whose step id is the module's id.
 */
export type PageFrame = "app" | "settings" | "setup";

/** A module's page, at `path` under its frame, such as `/time-off` under Settings for `/settings/time-off`. */
export interface WebModulePage {
  frame: PageFrame;
  path: `/${string}`;
  /** Reads the page's search parameters from the address; links to the page are typed by its result. */
  validateSearch?: (search: Record<string, unknown>) => object;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each page's middlewares take that page's own search.
  search?: { middlewares: readonly SearchMiddleware<any>[] };
  /** Best loaded with `lazyRouteComponent`, so its code loads only when the page opens. */
  component: RouteComponent;
  /** Pages that open inside this one, which renders them in its `Outlet`. */
  children?: readonly WebModuleChildPage[];
}

/** A page inside a module page, such as one item's panel at `/$itemId` under the list's page. */
export interface WebModuleChildPage {
  path: `/${string}`;
  component: RouteComponent;
}

/** A module's part of each extension point the app offers; each is optional. */
export interface WebModuleParts {
  /** Items in the app menu, after the built-in ones. */
  appMenu?: MenuItem[];
  /** Items in the Settings menu, under Modules, listed with the other modules' from A to Z. */
  settingsMenu?: MenuItem[];
  /** Tabs in a person's panel, after Overview; each shows for the people its hook says. */
  personTabs?: readonly PersonTabPart[];
  /** A warning in the dialog that asks to remove a person. */
  personRemoval?: PersonRemovalPart;
  personCache?: PersonCachePart;
  personHistory?: PersonHistoryPart;
  employmentTerms?: EmploymentTermsPart;
  termsSettings?: TermsSettingsPart;
  /** Read whether the build runs the module or not: what it wrote stays readable. */
  historyCauses?: HistoryCausesPart;
  today?: TodayCardsPart;
  setup?: SetupPart;
  agent?: AgentPart;
  /** What an approval of the module's records shows of each; without one, the record's first file. */
  approvalPreviews?: readonly ApprovalPreviewPart[];
}

/** Where a module's menu item sits. MAIN is the app menu; MANAGEMENT is the section under it. */
export type MenuSection = "MAIN" | "MANAGEMENT";

/** A module's item in a menu. */
export interface MenuItem {
  to: LinkProps["to"];
  label: string;
  icon?: Icon;
  /** The operation that opens what it links to; without one, only workspace settings open it. */
  operation?: string;
  /** The menu section. Defaults to MAIN. MANAGEMENT stays hidden until a profile or Admin or Owner. */
  section?: MenuSection;
  /** A full profile key, such as `expenses.FINANCE`. Holders, Admin and Owner see the item. */
  requiresProfile?: string;
}
