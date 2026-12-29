import { parseUuid } from "@getbroccoli/sdk";
import { ormOf, type Orm } from "@getbroccoli/sdk/db";
import {
  type FieldDescription,
  listRecords,
  type RecordTypeRegistration,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { locationRepository, locations } from "../db";
import type { Location } from "../domain";

/**
 * Company locations as a record type modules link to, pick from and filter by. Whoever reads any
 * person reads every location's name, as Settings lists them; only Settings changes them.
 */
export function locationRecordType(orm: Orm): RecordTypeRegistration {
  const repository = locationRepository(orm);
  return {
    graphqlType: "RecordRow",
    canonicalId: parseUuid,
    loadRecords: async (ids) =>
      new Map((await repository.findByIds(ids)).map((location) => [location.id, location])),
    // A deleted location stays readable, so history keeps the name it was linked under.
    readableIds: async (ctx, ids) =>
      new Set(
        (await ctx.recordScope(EMPLOYEE, "read")) === "none"
          ? []
          : ids.filter((id) => parseUuid(id) === id),
      ),
    // Settings history also records which terms new people start on there, an admin matter.
    hiddenFields: (ctx, ids) =>
      Promise.resolve(
        new Map(ctx.can("MANAGE_WORKSPACE") ? [] : ids.map((id) => [id, TERMS_HIDDEN])),
      ),
    port: {
      object: EMPLOYEE,
      label: "Location",
      labelPlural: "Locations",
      title: "name",
      fields: LOCATION_FIELDS,
      // A location is about nobody, so any read grant on people reaches every one.
      list: (ctx, args) =>
        listRecords(ctx, args, {
          db: orm,
          table: locations,
          id: locations.id,
          title: locations.name,
          scope: { object: EMPLOYEE },
          fields: LOCATION_FIELDS,
          columns: { name: locations.name },
          toRecord: locationRecord,
        }),
      read: async (ctx, ids, tx) =>
        new Map(
          (await readableLocations(tx ? ormOf(tx) : orm, ctx, ids)).map((location) => [
            location.id,
            locationRecord(location),
          ]),
        ),
    },
  };
}

const TERMS_HIDDEN: ReadonlySet<string> = new Set(["termsId"]);

/** The locations among `ids` that exist, when the caller reads any person; none otherwise. */
export async function readableLocations(
  orm: Orm,
  ctx: SecurityContext,
  ids: readonly string[],
): Promise<Location[]> {
  if ((await ctx.recordScope(EMPLOYEE, "read")) === "none") return [];
  return locationRepository(orm).findByIds(ids.flatMap((id) => parseUuid(id) ?? []));
}

const EMPLOYEE = "employee";

const LOCATION_FIELDS: FieldDescription[] = [
  { name: "name", label: "Name", kind: "text", filterable: true, searchable: true },
];

function locationRecord({ id, name }: Location) {
  return { id, title: name, values: { name } };
}
