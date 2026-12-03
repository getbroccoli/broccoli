import { type AnyRoute, createRoute } from "@tanstack/react-router";

import { addWebModules } from "@/addWebModules";
import { TimeOffPage, timeOffSearch, timeOffWebModule } from "@/features/timeOff";
import { requireModule } from "@/lib/modules";

import { routeTree as fileRouteTree, type FileRouteTypes } from "./routeTree.gen";
import { Route as authenticatedRoute } from "./routes/_authenticated";

// Every web module adds its parts once at page load, before the router reads them.
addWebModules([timeOffWebModule]);

// Feasibility spike: one module page as a code route under the generated `_authenticated` layout.
const timeOffRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/time-off",
  validateSearch: timeOffSearch,
  beforeLoad: ({ context }) => requireModule(context.enabledModules, "timeOff"),
  component: TimeOffPage,
});

// The generated tree has already given the layout its file children, as an array.
authenticatedRoute.addChildren([...(authenticatedRoute.children as AnyRoute[]), timeOffRoute]);

type CodeRoute = typeof timeOffRoute;

/** The generated file route types with the module's code route added, so links to it stay typed. */
export interface RouteTypes {
  fileRoutesByFullPath: FileRouteTypes["fileRoutesByFullPath"] &
    Record<CodeRoute["fullPath"], CodeRoute>;
  fullPaths: FileRouteTypes["fullPaths"] | CodeRoute["fullPath"];
  to: FileRouteTypes["to"] | CodeRoute["to"];
  fileRoutesByTo: FileRouteTypes["fileRoutesByTo"] & Record<CodeRoute["to"], CodeRoute>;
  id: FileRouteTypes["id"] | CodeRoute["id"];
  fileRoutesById: FileRouteTypes["fileRoutesById"] & Record<CodeRoute["id"], CodeRoute>;
}

export const routeTree = fileRouteTree._addFileTypes<RouteTypes>();
