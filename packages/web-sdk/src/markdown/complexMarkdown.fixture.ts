import { readFileSync } from "node:fs";

/** A Markdown field's length limit, `MAX_MARKDOWN_LENGTH`, which `markdown` may not import. */
const LENGTH_LIMIT = 20_000;

/** Text within the length limit that overflows the stack or blocks the Markdown parsers for seconds. */
export const HOSTILE_MARKDOWN = [
  { name: "quotes nested 5,000 deep", text: ">".repeat(5000) },
  { name: "quotes nested 2,000 deep", text: ">".repeat(2000) },
  { name: "ordered lists nested on one line", text: "1. ".repeat(6666) },
  { name: "quotes in list items nested on one line", text: "- > ".repeat(3000) },
  { name: "alternating emphasis delimiters", text: "_*".repeat(10_000) },
  { name: "emphasis delimiters between letters", text: "*a_".repeat(6666) },
  { name: "emphasis delimiters before brackets", text: "*[".repeat(10_000) },
  { name: "one star per letter", text: "*a".repeat(10_000) },
  { name: "strikethrough delimiters", text: "~a".repeat(10_000) },
  { name: "emphasis delimiters over many lines", text: `${"_*".repeat(10)}\n`.repeat(950) },
  {
    name: "emphasis delimiters over many quoted lines",
    text: `> ${"_*".repeat(10)}\n`.repeat(860),
  },
  { name: "emphasis after an indented fence", text: `    \`\`\`\n${"_*".repeat(9900)}` },
  {
    name: "emphasis after a fence with a backtick in its info",
    text: `\`\`\`a\`b\n${"_*".repeat(9900)}`,
  },
];

/** Agent-written Markdown that must keep its formatting, with an element its rendering shows. */
export const NORMAL_MARKDOWN = [
  { name: "the editor fixture", text: fixture("markdownEditor.fixture.md"), element: "<table>" },
  { name: "the styles fixture", text: fixture("markdownEditorStyles.fixture.md"), element: "<h2>" },
  {
    name: "lists nested six deep",
    text: nested((depth) => `${"  ".repeat(depth)}- level ${depth}`),
    element: "<ul>",
  },
  { name: "lists nested on one line", text: "1. - 1. - 1. - deep\n", element: "<ol>" },
  { name: "quotes nested five deep", text: "> > > > > deep\n", element: "<blockquote>" },
  {
    name: "a list in a quote",
    text: nested((depth) => `> ${"  ".repeat(depth)}- level ${depth}`),
    element: "<blockquote>",
  },
  { name: "a wide table", text: table(40, 20), element: "<table>" },
  { name: "a long table", text: table(3, 800), element: "<table>" },
  { name: "a long code fence of > _ and *", text: codeFence("```"), element: "<pre>" },
  { name: "a long tilde fence of > _ and *", text: codeFence("~~~"), element: "<pre>" },
  { name: "a long checklist with bold labels", text: checklist(400), element: "<strong>" },
  { name: "a 20,000-character description", text: description(), element: "<h2>" },
];

function fixture(name: string): string {
  return readFileSync(new URL(name, import.meta.url), "utf8");
}

function nested(line: (depth: number) => string): string {
  return Array.from({ length: 6 }, (_, depth) => line(depth)).join("\n");
}

function table(columns: number, rows: number): string {
  const row = (cell: string) => `| ${Array.from({ length: columns }, () => cell).join(" | ")} |\n`;
  return row("Head") + row("---") + row("cell").repeat(rows);
}

function codeFence(fence: string): string {
  const line = `${">".repeat(200)} ${"_*".repeat(400)} ${"~".repeat(50)}\n`;
  return `${fence}text\n${line.repeat(15)}${fence}\n`;
}

function checklist(items: number): string {
  return Array.from(
    { length: items },
    (_, n) => `- [ ] **Step ${n}**: check the _owner_ of item_${n}\n`,
  ).join("");
}

/** An ordinary description in every common construct, repeated up to the length limit. */
function description(): string {
  const section = [
    "# Rollout plan",
    "",
    "We ship the **new notes** to the _first_ team on Monday, then [everyone](https://example.com/plan) a week later. Read `notes_config` and the ~~old~~ new guide first.",
    "",
    "1. Prepare",
    "   - Ask the **owners**",
    "     - Write down _who_ answers",
    "2. Ship",
    "",
    "- [x] Pick the editor",
    "- [ ] Train the team",
    "",
    "> Keep the old notes for a month.",
    "> > Ask before deleting them.",
    "",
    "| Team | Date | Owner |",
    "| :--- | :--: | ----: |",
    "| Sales | 3 March | **Ana** |",
    "| Support | 10 March | _Ben_ |",
    "",
    "```ts",
    "const notes_by_owner = { owner_id: 1 } > 0;",
    "```",
    "",
  ].join("\n");
  return section.repeat(Math.floor(LENGTH_LIMIT / section.length));
}
