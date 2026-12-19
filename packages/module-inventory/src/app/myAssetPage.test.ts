import { expect, it } from "vitest";

import { myAssetPage } from "./myAssetPage";

it("offers the model's manuals as a quiet button", () => {
  expect(JSON.stringify(myAssetPage.spec)).toContain(
    '"manuals":{"type":"Button","props":{"label":"Manuals on the model page","variant":"secondary"}',
  );
});
