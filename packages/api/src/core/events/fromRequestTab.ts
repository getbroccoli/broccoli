import type { RequestHandler } from "express";

import { fromTab, tabOf } from "./eventBus";

/** The header a browser tab names itself in, as its live stream does in its `tab` parameter. */
const TAB_HEADER = "x-broccoli-tab";

/** Runs the rest of the request for the tab it names; after the body is read, whose stream would lose it. */
export const fromRequestTab: RequestHandler = (request, _response, next) =>
  fromTab(tabOf(request.get(TAB_HEADER)), next);
