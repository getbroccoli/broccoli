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
