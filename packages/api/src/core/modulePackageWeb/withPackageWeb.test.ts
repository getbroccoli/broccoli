import { expect, it } from "vitest";

import { withPackageWeb } from "./withPackageWeb";

const hex = "1234abcd".repeat(8);
const web = {
  digest: `sha256:${hex}`,
  folder: "fleet",
  entry: "web/index.js",
  files: ["web/index.js"],
};
const shell = "<html><head><title>Broccoli</title></head><body></body></html>";
const base = `/module-packages/${hex}/web`;

it("places the selected package's entry and stylesheet immediately before the end of the head", () => {
  const descriptor = {
    moduleId: "acme.fleet",
    version: "0.1.1",
    web: { ...web, stylesheet: "web/styles.css", files: [...web.files, "web/styles.css"] },
  };
  const meta = `<meta name="broccoli-module-packages" content="[{&quot;id&quot;:&quot;acme.fleet&quot;,&quot;version&quot;:&quot;0.1.1&quot;,&quot;entry&quot;:&quot;${base}/index.js&quot;,&quot;stylesheet&quot;:&quot;${base}/styles.css&quot;}]">`;

  expect(withPackageWeb(shell, [descriptor])).toBe(shell.replace("</head>", meta + "</head>"));
});

it("escapes JSON and HTML characters in the metadata attribute", () => {
  const html = withPackageWeb(shell, [{ moduleId: `a&b"c'd<e>f`, version: "0.1.1", web }]);

  expect(html).toContain(String.raw`a&amp;b\&quot;c&#39;d&lt;e&gt;f`);
});

it("omits the stylesheet key for a package without a stylesheet", () => {
  const html = withPackageWeb(shell, [{ moduleId: "acme.fleet", version: "0.1.1", web }]);

  expect(html).toContain(
    `content="[{&quot;id&quot;:&quot;acme.fleet&quot;,&quot;version&quot;:&quot;0.1.1&quot;,&quot;entry&quot;:&quot;${base}/index.js&quot;}]"`,
  );
});

it("names each package's module version in the metadata", () => {
  const html = withPackageWeb(shell, [{ moduleId: "acme.fleet", version: "0.1.1", web }]);

  expect(html).toContain(
    "&quot;id&quot;:&quot;acme.fleet&quot;,&quot;version&quot;:&quot;0.1.1&quot;",
  );
});

it.each(["<html></html>", "<head></head><head></head>"])(
  "refuses an ambiguous or missing head in %s",
  (html) => {
    expect(() => withPackageWeb(html, [{ moduleId: "acme.fleet", version: "0.1.1", web }])).toThrow(
      new Error("The web app's index.html must have exactly one </head> for the module packages."),
    );
  },
);

it("returns the original shell when no packages are selected", () => {
  expect(withPackageWeb("<title>Broccoli</title>", [])).toBe("<title>Broccoli</title>");
});
