import type {
  PageFrame,
  WebModuleChildPage,
  WebModuleDefinition,
  WebModulePage,
} from "@getbroccoli/web-sdk/module";
import { type AnyRoute, createRoute } from "@tanstack/react-router";

import { moduleSetupPage, requireSetupPage } from "@/features/setup";
import { requireModule } from "@/lib/modules";

import { routeTree, type FileRouteTypes } from "./routeTree.gen";
import { Route as rootRoute } from "./routes/__root";
import { Route as appFrame } from "./routes/_authenticated";
import { Route as settingsFrame } from "./routes/_authenticated/settings";

/**
 * Mounts each module's pages under their frames in the generated route tree and returns the
 * tree typed with them, so links to module pages stay typed. It runs once, before the router.
 */
export function mountModulePages<const TDefinitions extends readonly WebModuleDefinition[]>(
  definitions: TDefinitions,
) {
  const pagesByFrame = framePages(definitions);
  // The frames are the generated routes themselves, so a second call would mount pages twice.
  if (mounted) throw new Error("Module pages are mounted once");
  addToFrames(pagesByFrame);
  mounted = true;
  return routeTree._addFileTypes<WithModulePages<PageRoutes<TDefinitions[number]>>>();
}

/** Refuses pages the router would not take, leaving the route tree as it was. */
export function checkModulePages(definitions: readonly WebModuleDefinition[]): void {
  const frames = Object.values(FRAMES) as AnyRoute[];
  const childrenBefore = frames.map(({ children }) => children as unknown);
  try {
    addToFrames(framePages(definitions));
    refuseTakenAddresses(routeTree);
  } finally {
    frames.forEach((frame, index) => {
      frame.children = childrenBefore[index];
    });
  }
}

/** The route each frame's pages go under. */
const FRAMES = { app: appFrame, settings: settingsFrame, setup: rootRoute };

let mounted = false;

type FramePages = { parent: AnyRoute; pages: AnyRoute[] };

/** Each frame's route with the pages the definitions put under it. */
function framePages(definitions: readonly WebModuleDefinition[]): FramePages[] {
  for (const { id, pages } of definitions) {
    // A packaged module is plain JavaScript, so its page may name a frame its types would refuse.
    const unknown = pages?.find(({ frame }) => !Object.hasOwn(FRAMES, frame));
    if (unknown)
      throw new Error(`The web module ${id} has a page in the unknown frame ${unknown.frame}`);
  }
  return (Object.keys(FRAMES) as PageFrame[]).map((frame) => ({
    parent: FRAMES[frame] as AnyRoute,
    pages: definitions.flatMap((definition) =>
      (definition.pages ?? [])
        .filter((page) => page.frame === frame)
        .map((page) => mountedPage(definition, page)),
    ),
  }));
}

function addToFrames(pagesByFrame: readonly FramePages[]): void {
  for (const { parent, pages } of pagesByFrame) {
    // The generated tree has already given each frame its file children, as an array.
    parent.addChildren([...(parent.children as AnyRoute[]), ...pages]);
  }
}

/**
 * Refuses a module's page at an address the app or another module has, which would take it over,
 * and two routes with one id, on which the router throws. A module may share its own addresses.
 */
function refuseTakenAddresses(
  route: AnyRoute,
  owners = new Map<string, string>(),
  ids = new Set<string>(),
  owner = CORE,
): void {
  // Gives the route its id and full path, as creating the router does again.
  route.init(ids.size);
  const { id, fullPath } = route as { id: string; fullPath: string };
  const addresses = addressesOf(fullPath);
  if (ids.has(id) || addresses.some((address) => (owners.get(address) ?? owner) !== owner))
    throw new Error(`The app already has a page at ${fullPath}`);
  ids.add(id);
  for (const address of addresses) owners.set(address, owner);
  for (const child of Object.values((route.children ?? {}) as Record<string, AnyRoute>)) {
    refuseTakenAddresses(child, owners, ids, pageOwners.get(child) ?? owner);
  }
}

/** The owner of the app's own routes; no module has an empty id. */
const CORE = "";

/** The module each page's route belongs to. */
const pageOwners = new WeakMap<AnyRoute, string>();

/**
 * The addresses the router opens a path at, whatever its case, closing slash and parameter names:
 * a path with an optional parameter opens both with and without it.
 */
function addressesOf(fullPath: string): string[] {
  let addresses = [""];
  for (const segment of fullPath.toLowerCase().split("/").filter(Boolean)) {
    const address = segment.replace(/^\$.+/, "{$param}").replace(/\{-?\$[^}]+\}/, "{$param}");
    const longer = addresses.map((start) => `${start}/${address}`);
    addresses = /^[^$]*\{-\$/.test(segment) ? [...addresses, ...longer] : longer;
  }
  return addresses;
}

function mountedPage(definition: WebModuleDefinition, page: WebModulePage): AnyRoute {
  if (page.frame === "setup") requireSetupStep(definition, page);
  const route: AnyRoute = pageRoute(FRAMES[page.frame], page, definition.id);
  pageOwners.set(route, definition.id);
  const children = (page.children ?? []).map((child) => childRoute(route, child));
  return children.length > 0 ? route.addChildren(children) : route;
}

/** A setup page is its module's setup step: setup knows the step by the module's id and opens its path. */
function requireSetupStep({ id, parts }: WebModuleDefinition, page: WebModulePage): void {
  const step = parts.setup?.page;
  if (step?.id !== id || step.path !== `/setup${page.path}`)
    throw new Error(`The web module ${id} has a setup page but no setup step with its id and path`);
}

function pageRoute<TParent extends AnyRoute, TPage extends WebModulePage>(
  parent: TParent,
  page: TPage,
  moduleId: string,
) {
  const setup = page.frame === "setup";
  return createRoute({
    getParentRoute: () => parent,
    // Setup has no layout route of its own: its pages sit under the root at `/setup/…`.
    path: (setup ? `/setup${page.path}` : page.path) as FramePath<TPage>,
    validateSearch: page.validateSearch as TPage["validateSearch"],
    search: page.search && { middlewares: [...page.search.middlewares] },
    beforeLoad: (options) => {
      // Every frame is the root or below it, so the gate carries the root's context.
      const rootGate = options as unknown as RootGate;
      requireModule(rootGate.context.enabledModules, moduleId);
      if (setup) requireSetupPage(moduleId, rootGate);
    },
    component: setup ? moduleSetupPage(moduleId, page.component) : page.component,
  });
}

function childRoute<TParent extends AnyRoute, TChild extends WebModuleChildPage>(
  parent: TParent,
  child: TChild,
) {
  return createRoute({
    getParentRoute: () => parent,
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- keeps the literal path, so its params stay typed.
    path: child.path as TChild["path"],
    component: child.component,
  });
}

/** The generated file route types with the module pages' routes added. */
export interface WithModulePages<TRoutes extends AnyRoute> {
  fileRoutesByFullPath: FileRouteTypes["fileRoutesByFullPath"] & {
    [R in TRoutes as R["fullPath"]]: R;
  };
  fullPaths: FileRouteTypes["fullPaths"] | TRoutes["fullPath"];
  to: FileRouteTypes["to"] | TRoutes["to"];
  fileRoutesByTo: FileRouteTypes["fileRoutesByTo"] & { [R in TRoutes as R["to"]]: R };
  id: FileRouteTypes["id"] | TRoutes["id"];
  fileRoutesById: FileRouteTypes["fileRoutesById"] & { [R in TRoutes as R["id"]]: R };
}

/** Every route the definitions' pages add; a widened page list adds none, so it cannot type any path. */
type PageRoutes<TDefinition> =
  TDefinition extends WebModuleDefinition<infer TPages>
    ? number extends TPages["length"]
      ? never
      : TPages[number] extends infer TPage extends WebModulePage
        ? TPage extends WebModulePage
          ? PageRouteOf<TPage> | ChildRoutesOf<TPage>
          : never
        : never
    : never;

type PageRouteOf<TPage extends WebModulePage> =
  FrameRoute<TPage["frame"]> extends infer TParent extends AnyRoute
    ? ReturnType<typeof pageRoute<TParent, TPage>>
    : never;

type ChildRoutesOf<TPage extends WebModulePage> =
  TPage["children"] extends readonly (infer TChild extends WebModuleChildPage)[]
    ? PageRouteOf<TPage> extends infer TParent extends AnyRoute
      ? TChild extends WebModuleChildPage
        ? ReturnType<typeof childRoute<TParent, TChild>>
        : never
      : never
    : never;

type FrameRoute<TFrame extends PageFrame> = (typeof FRAMES)[TFrame];

/** A page's path from the root under its frame's parent route. */
type FramePath<TPage extends WebModulePage> = TPage["frame"] extends "setup"
  ? `/setup${TPage["path"]}`
  : TPage["path"];

type RootGate = Parameters<typeof requireSetupPage<unknown>>[1] & {
  context: { enabledModules: ReadonlySet<string> };
};
