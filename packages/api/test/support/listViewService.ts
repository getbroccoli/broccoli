import type { Orm } from "@getbroccoli/sdk/db";

import { createListViewService } from "../../src/core/listViews";
import { createLogger } from "../../src/core/logger";

export function listViewService(orm: Orm) {
  return createListViewService({ orm, logger: createLogger("silent") });
}
