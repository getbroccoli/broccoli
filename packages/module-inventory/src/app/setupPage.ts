import type { AppPageDeclaration } from "@getbroccoli/sdk/module";
import type { Orm } from "@getbroccoli/sdk/db";

import { setupRepository } from "../db";
import { MODEL, SETUP_PATH } from "./names";
import { CATALOG } from "./pageParts";

/** Setup as a checked address, so a navigate to it is allowed; the web module draws it there. */
export const setupPage: AppPageDeclaration = {
  path: SETUP_PATH,
  frame: "app",
  catalog: CATALOG,
  spec: {
    root: "page",
    elements: {
      page: { type: "Page", props: { title: "Set up inventory" }, children: [] },
    },
  },
};

/** Opens setup in place of a page while inventory is untouched, for whoever may add every model. */
export function setupFirst(orm: Orm): NonNullable<AppPageDeclaration["opensFirst"]> {
  return {
    page: SETUP_PATH,
    when: async (ctx) =>
      (await ctx.recordScope(MODEL, "create")) === "all" &&
      (await setupRepository(orm).isUntouched()),
  };
}
