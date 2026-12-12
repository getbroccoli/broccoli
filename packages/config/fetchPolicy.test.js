import { Linter } from "eslint";
import { expect, it } from "vitest";

import { fetchPolicyConfig } from "./webDocuments.js";

const { plugins, rules } = fetchPolicyConfig({ folder: "src" });
const lint = (code) => new Linter().verify(code, { plugins, rules }, "src/a.js");

it("reports a fetch policy other than cache-first without a reason", () => {
  const messages = lint(`useQuery(Doc, { fetchPolicy: "network-only" });`);

  expect(messages).toMatchObject([{ ruleId: "broccoliFetchPolicy/fetch-policy-reason" }]);
});

it("accepts a fetch policy with its reason above it, and cache-first without one", () => {
  const messages = lint(`
    useQuery(Doc, {
      // Sandbox status changes on the server with no history line.
      fetchPolicy: "network-only",
    });
    useQuery(Other, { fetchPolicy: "cache-first" });
    // Previews are computed on the server and never kept.
    const preview = useQuery(Preview, { fetchPolicy: "no-cache" });
  `);

  expect(messages).toEqual([]);
});
