import { expect, it } from "vitest";

import { parseRecordType, publicRecordType } from "./index";

it.for([
  ["EMPLOYEE", "employee"],
  ["TIME_OFF", "time_off"],
  ["acme.fleet.Job", "acme.fleet.Job"],
  ["acme.fleet.job", "acme.fleet.job"],
] as const)("maps public id %s to stored type %s and back", ([publicId, stored]) => {
  const parsed = parseRecordType(publicId);

  expect(parsed).toBe(stored);
  expect(publicRecordType(parsed!)).toBe(publicId);
});

it.for(["employee", "Employee"])("refuses lowercase or mixed-case built-in id %s", (id) => {
  expect(parseRecordType(id)).toBeNull();
});
