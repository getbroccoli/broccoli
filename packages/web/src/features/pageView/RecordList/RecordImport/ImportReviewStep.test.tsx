import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { ImportReviewStep } from "./ImportReviewStep";

it("names each new linked record once, under its field", () => {
  const html = renderToStaticMarkup(
    <ImportReviewStep
      file={{
        sheet: null,
        columns: [],
        rows: [],
        fields: [],
        labels: {},
        mapping: {},
        mappedBy: "MAPPED_BY_HEADER_NAMES",
      }}
      mapping={{}}
      reviews={[]}
      newRecords={[
        { field: "asset", title: "Drill" },
        { field: "site", title: "Leeds" },
        { field: "asset", title: "Ladder" },
      ]}
      fields={[
        { name: "asset", label: "Asset" },
        { name: "site", label: "Site" },
      ]}
      created={null}
    />,
  );
  // The text between tags, in order; reading it leaves the markup as React rendered it.
  const text = [...html.matchAll(/>([^<]*)</g)].map(([, part]) => part).join("");

  expect(text).toContain("Adds new asset: Drill, Ladder");
  expect(text).toContain("Adds new site: Leeds");
});
