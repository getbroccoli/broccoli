import { expect, it } from "vitest";

import { HOSTILE_MARKDOWN, NORMAL_MARKDOWN } from "./complexMarkdown.fixture";
import { tooComplexToFormat } from "./tooComplexToFormat";

it.for(HOSTILE_MARKDOWN)("finds $name too complex to format", ({ text }) => {
  expect(tooComplexToFormat(text)).toBe(true);
});

it.for(NORMAL_MARKDOWN)("formats $name", ({ text }) => {
  expect(tooComplexToFormat(text)).toBe(false);
});

it("formats quotes nested 100 deep, but not 101", () => {
  expect(tooComplexToFormat(">".repeat(100))).toBe(false);
  expect(tooComplexToFormat(">".repeat(101))).toBe(true);
});

it("formats 3,000 emphasis delimiters, but not 3,001", () => {
  expect(tooComplexToFormat("*a".repeat(3000))).toBe(false);
  expect(tooComplexToFormat("*a".repeat(3001))).toBe(true);
});

it("finds a long table with one huge cell too complex to format, but not a long table of short cells", () => {
  const head = "| A | B |\n| - | - |\n";
  const rows = "| 1 | 2 |\n".repeat(1000);
  const hugeCell = `| ${"a".repeat(8000)} | 2 |\n`;
  const shortCells = `| ${"Support".repeat(5)} | 10 March |\n`.repeat(300);

  expect.soft(tooComplexToFormat(head + rows + hugeCell)).toBe(true);
  expect(tooComplexToFormat(head + shortCells)).toBe(false);
});

it("counts emphasis delimiters on indented lines that continue a paragraph, but not in indented code", () => {
  const indented = `    ${"*a".repeat(100)}\n`.repeat(31);

  expect.soft(tooComplexToFormat(`Intro\n${indented}`)).toBe(true);
  expect(tooComplexToFormat(`Intro\n\n${indented}`)).toBe(false);
});

it("checks each text before parsing it, in a few milliseconds", () => {
  for (const { text } of [...HOSTILE_MARKDOWN, ...NORMAL_MARKDOWN]) {
    const start = performance.now();
    tooComplexToFormat(text);

    expect(performance.now() - start).toBeLessThan(20);
  }
});
