import { expect, test } from "vitest";

import { EMPLOYEE_VISIBILITIES, employeeFileReaders, employeeVisibility } from "./visibility";

test("every employee visibility reads as the people ticked for it", () => {
  const ticked = EMPLOYEE_VISIBILITIES.map(employeeFileReaders);

  expect(ticked).toEqual([
    { employee: false, manager: false },
    { employee: true, manager: false },
    { employee: false, manager: true },
    { employee: true, manager: true },
  ]);
  expect(ticked.map(employeeVisibility)).toEqual(EMPLOYEE_VISIBILITIES);
});
