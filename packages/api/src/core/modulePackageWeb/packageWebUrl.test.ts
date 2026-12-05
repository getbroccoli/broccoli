import { expect, it } from "vitest";

import { packageWebUrl, parsePackageWebPath } from "./packageWebUrl";

const hex = "abcdef01".repeat(8);
const base = `/module-packages/${hex}`;

it("builds the web entry URL from the package digest and archive path", () => {
  expect(packageWebUrl(`sha256:${hex}`, "web/index.js")).toBe(`${base}/web/index.js`);
});

it.each([
  ["web/index.js", "web/index.js"],
  ["web/assets/fleet%20page.css", "web/assets/fleet page.css"],
])("reads the digest and decoded archive path for %s", (encoded, path) => {
  expect(parsePackageWebPath(`${base}/${encoded}`)).toEqual({ digest: `sha256:${hex}`, path });
});

it.each([
  ["a short digest", `/module-packages/${hex.slice(1)}/web/index.js`],
  ["a long digest", `/module-packages/${hex}0/web/index.js`],
  ["an uppercase digest", `/module-packages/${hex.toUpperCase()}/web/index.js`],
  ["a non-hex digit", `/module-packages/g${hex.slice(1)}/web/index.js`],
  ["a directory outside web", `${base}/server/index.js`],
  ["a different extension", `${base}/web/index.mjs`],
  ["malformed percent encoding", `${base}/web/%.js`],
  ["an encoded slash", `${base}/web/assets%2Findex.js`],
  ["a lowercase encoded slash", `${base}/web/assets%2findex.js`],
  ["an encoded backslash", `${base}/web/assets%5Cindex.js`],
  ["a lowercase encoded backslash", `${base}/web/assets%5cindex.js`],
  ["a dot segment", `${base}/web/./index.js`],
  ["an encoded dot segment", `${base}/web/%2E/index.js`],
  ["a parent segment", `${base}/web/assets/../index.js`],
  ["an encoded parent segment", `${base}/web/assets/%2e%2e/index.js`],
  ["an empty segment", `${base}/web//index.js`],
])("refuses %s", (_, path) => {
  expect(parsePackageWebPath(path)).toBeUndefined();
});
