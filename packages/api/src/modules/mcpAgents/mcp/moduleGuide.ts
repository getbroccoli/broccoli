import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { SDK_VERSION } from "@broccoli/sdk/module";

const require = createRequire(import.meta.url);

/**
 * The web SDK's version, `WEB_SDK_VERSION`, read from its package.json: its module entry's types
 * need the DOM and JSX, which the server does not compile.
 */
const { version: webSdkVersion } = require("@broccoli/web-sdk/package.json") as { version: string };

/**
 * The guide to building a module, as the SDK ships it, naming the SDK versions this build runs;
 * read once, so a build without it does not start.
 */
export const MODULE_GUIDE = readFileSync(require.resolve("@broccoli/sdk/moduleGuide.md"), "utf8")
  .replaceAll("{{sdkVersion}}", SDK_VERSION)
  .replaceAll("{{webSdkVersion}}", webSdkVersion);
