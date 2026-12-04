import { customFieldsService } from "@broccoli/api/testing";
import type { Orm } from "@broccoli/sdk/db";

import { EXAMPLE_FIELDS } from "./exampleFieldsModule";

export async function loadedExampleFields(
  orm: Orm,
  fields = EXAMPLE_FIELDS,
): Promise<ReturnType<typeof customFieldsService>> {
  const service = customFieldsService(orm, [{ id: "example", fields }]);
  await service.load();
  return service;
}
