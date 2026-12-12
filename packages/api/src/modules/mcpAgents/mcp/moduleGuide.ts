import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { SDK_VERSION } from "@getbroccoli/sdk/module";

import { WEB_SDK_VERSION } from "../../../core/modulePackageWeb";

const require = createRequire(import.meta.url);

/**
 * The guide to building a module, as the SDK ships it, naming the SDK versions this build runs;
 * read once, so a build without it does not start.
 */
export const MODULE_GUIDE = readFileSync(require.resolve("@getbroccoli/sdk/moduleGuide.md"), "utf8")
  .replaceAll("{{sdkVersion}}", SDK_VERSION)
  .replaceAll("{{webSdkVersion}}", WEB_SDK_VERSION);

/** What changed in each version of the SDK and the web SDK, newest first, as the packages ship it. */
export const SDK_CHANGELOG = ["@getbroccoli/sdk", "@getbroccoli/web-sdk"]
  .map((name) => readFileSync(require.resolve(`${name}/CHANGELOG.md`), "utf8"))
  .join("\n");

// The tool's part ends where the folder section starts; a guide without it does not start the build.
const START_END = MODULE_GUIDE.indexOf("\n## Your module's folder");
if (START_END < 0) throw new Error("The module guide has no section Your module's folder");

/**
 * What `sandbox_module_guide` answers: the guide up to its folder section, the versions and the
 * workflow, then where the whole guide is; agents' harnesses cut a long tool result.
 */
export function moduleGuideStart(origin: string): string {
  return `${MODULE_GUIDE.slice(0, START_END)}

## The whole guide

This is only the guide's start. Before you build, change or debug a module, download the whole guide from ${origin}/api/module-guide into a local file and read it whole; keep it as a skill.
`;
}
