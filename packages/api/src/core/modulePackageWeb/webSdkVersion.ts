import { createRequire } from "node:module";

/**
 * The web SDK's version, read from its package.json: its module entry's types need the DOM and
 * JSX, which the server does not compile.
 */
export const WEB_SDK_VERSION = (
  createRequire(import.meta.url)("@getbroccoli/web-sdk/package.json") as { version: string }
).version;
