import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

import { downloadCommand, uploadCommand } from "./linkCommand";

const ticket = "ticket-31261234";
const url = "https://acme.example/api/agent-files";

const HOSTILE_NAMES = [
  "report with spaces.pdf",
  "single'quote.pdf",
  'double"quote.pdf',
  "$(touch pwned).pdf",
  "`touch pwned2`.pdf",
  "../../etc/passwd",
  ".bashrc",
  "-leading-dash.pdf",
  "line\nbreak.pdf",
];

it.each(HOSTILE_NAMES)("sends %j as one upload argument without running it", async (name) => {
  const result = await run(`${uploadCommand({ ticket, url, path: name })}`);

  expect(result.directory).toEqual([]);
  expect(result.calls).toBe("x");
  expect(result.args).toEqual([
    "-sS",
    "--fail-with-body",
    "-H",
    "@-",
    "--data-binary",
    `@${name}`,
    url,
  ]);
  expect(result.stdin).toBe(`Authorization: Bearer ${ticket}\n`);
  expect(result.args.every((argument) => !argument.includes(ticket))).toBe(true);
});

it.each(HOSTILE_NAMES)("saves %j under a safe broccoli name", async (name) => {
  const result = await run(`${downloadCommand({ ticket, url, fileName: name })}`);

  expect(result.directory).toEqual([]);
  expect(result.calls).toBe("x");
  const savedName = result.args[result.args.indexOf("-o") + 1]!;
  expect(savedName.startsWith("broccoli-")).toBe(true);
  expect(savedName).not.toContain("/");
  expect(savedName).not.toContain("\n");
  expect(result.args).toEqual(["-sS", "--fail", "-X", "POST", "-H", "@-", "-o", savedName, url]);
  expect(result.stdin).toBe(`Authorization: Bearer ${ticket}\n`);
  expect(result.args.every((argument) => !argument.includes(ticket))).toBe(true);
});

it("shortens a long name to what a file system takes, keeping its extension", async () => {
  const fileName = `${"ж".repeat(251)}.pdf`;

  const { args } = await run(downloadCommand({ ticket, url, fileName }));

  const savedName = args[args.indexOf("-o") + 1]!;
  expect(savedName).toMatch(/^broccoli-ж+\.pdf$/);
  expect(Buffer.byteLength(savedName)).toBe(255);
});

it("shortens a name whose extension alone is too long", async () => {
  const { args } = await run(downloadCommand({ ticket, url, fileName: `a.${"ж".repeat(250)}` }));

  const savedName = args[args.indexOf("-o") + 1]!;
  expect(savedName).toMatch(/^broccoli-a\.ж+$/);
  expect(Buffer.byteLength(savedName)).toBeLessThanOrEqual(255);
});

async function run(command: string) {
  const root = await mkdtemp(join(tmpdir(), "agent-link-command-"));
  const folder = join(root, "folder");
  const capture = join(root, "capture");
  await mkdir(folder);
  await mkdir(capture);
  try {
    const script = `
      curl() {
        printf 'x' >> "$CAPTURE_DIR/calls"
        printf '%s\\0' "$@" > "$CAPTURE_DIR/args"
        cat > "$CAPTURE_DIR/stdin"
      }
      ${command}
    `;
    const result = spawnSync("sh", ["-c", script], {
      cwd: folder,
      env: { ...process.env, CAPTURE_DIR: capture },
      encoding: "utf8",
    });
    if (result.status !== 0) {
      throw new Error(`Command failed: ${result.stderr}`);
    }
    const args = (await readFile(join(capture, "args"), "utf8")).split("\0");
    args.pop();
    return {
      directory: await readdir(folder),
      calls: await readFile(join(capture, "calls"), "utf8"),
      args,
      stdin: await readFile(join(capture, "stdin"), "utf8"),
    };
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
