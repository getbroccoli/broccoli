import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { HOSTILE_MARKDOWN, NORMAL_MARKDOWN } from "./complexMarkdown.fixture";
import { Markdown } from "./Markdown";

it.for(HOSTILE_MARKDOWN)("shows $name as plain text, quickly", ({ text }) => {
  const start = performance.now();
  const html = rendered(text);

  expect(performance.now() - start).toBeLessThan(500);
  expect(html).toContain(escaped(text));
});

it("shows text too complex to format escaped, with its line breaks and spaces kept", () => {
  const text = `${">".repeat(5000)} <b>"bold"</b> & 'more'\n\n  indented`;

  const html = rendered(text);

  expect(html).toContain(escaped(text));
  expect(html).not.toContain("<b>");
  expect(html).toMatch(/whitespace-pre-wrap|white-space:\s*pre-wrap/);
});

it.for(NORMAL_MARKDOWN)("formats $name", ({ text, element }) => {
  expect(rendered(text)).toContain(element);
});

function rendered(text: string): string {
  return renderToStaticMarkup(createElement(Markdown, { text }));
}

/** The text as React writes it into HTML. */
function escaped(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#x27;");
}
