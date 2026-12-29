import { expect, it } from "vitest";

import { myInventoryPage } from "./myInventoryPage";

it("hides My team while none of the viewer's reports hold an asset", () => {
  expect(JSON.stringify(myInventoryPage.spec)).toContain(
    '"teamTab":{"type":"Tab","props":{"label":"My team","count":true,"hideWhenEmpty":true}',
  );
});
