import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";

import { readReleaseStep } from "./releaseStepFile";

const warning = { code: "APP_MENU_ICON_MISSING", moduleId: "acme.issues", path: "/issues" };

it.each([
  { name: "unknown code", warnings: [{ ...warning, code: "UNRECOGNIZED" }] },
  { name: "non-route path", warnings: [warning, { ...warning, path: "Issues board" }] },
  { name: "extra raw label", warnings: [{ ...warning, label: "Issues board" }] },
  {
    name: "too many entries",
    warnings: Array.from({ length: 11 }, (_, i) => ({ ...warning, path: `/issues/${i}` })),
  },
])(
  "keeps a valid journal report when its optional warning list is malformed ($name)",
  async ({ warnings }) => {
    const folder = await mkdtemp(join(tmpdir(), "broccoli-release-step-"));
    onTestFinished(() => rm(folder, { recursive: true, force: true }));
    const journals = [{ journal: "core", applied: 2 }];
    await writeFile(join(folder, "release-step.json"), JSON.stringify({ journals, warnings }));

    expect(await readReleaseStep(folder)).toEqual({ journals });
  },
);
