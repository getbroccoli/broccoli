import { expect, it } from "vitest";

import { markdownUrl } from "./markdownUrl";

it.for(["https://x.test/a", "HTTP://x.test", "mailto:a@x.test"])("keeps the link %s", (url) => {
  expect(markdownUrl(url, "href")).toBe(url);
});

it.for([
  "javascript:alert(1)",
  "JavaScript:alert(1)",
  " javascript:alert(1)",
  "java\tscript:alert(1)",
  "data:text/html,<b>x</b>",
  "vbscript:msgbox(1)",
  "file:///etc",
  "/apps/x",
  "//evil.test",
  "#top",
  "attachment:00000000-0000-4000-8000-000000000001",
])("drops the link %j", (url) => {
  expect(markdownUrl(url, "href")).toBe("");
});

it.for([
  "https://x.test/a.png",
  "http://x.test/a.png",
  "attachment:00000000-0000-4000-8000-000000000001",
])("keeps the image source %s", (url) => {
  expect(markdownUrl(url, "src")).toBe(url);
});

it.for(["javascript:alert(1)", "data:image/png;base64,AAAA", "mailto:a@x.test", "/a.png"])(
  "drops the image source %j",
  (url) => {
    expect(markdownUrl(url, "src")).toBe("");
  },
);
