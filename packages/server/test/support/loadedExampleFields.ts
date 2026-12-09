import { customFieldsService } from "@getbroccoli/api/testing";
import type { Orm } from "@getbroccoli/sdk/db";

import { EXAMPLE_FIELDS } from "./exampleFieldsModule";

export async function loadedExampleFields(
  orm: Orm,
  fields = EXAMPLE_FIELDS,
): Promise<ReturnType<typeof customFieldsService>> {
  const service = customFieldsService(orm, [{ id: "example", fields }]);
  await service.load();
  return service;
}
