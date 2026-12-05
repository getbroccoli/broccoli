import { defineWebModule } from "@broccoli/web-sdk/module";

// eslint-disable-next-line boundaries/no-unknown-dependencies -- the package's own manifest, outside its source folders.
import manifest from "../broccoli-module.json" with { type: "json" };

/** Fleet's web entry: its screens are its manual processes' pages, so it adds no parts of its own. */
export default defineWebModule({ id: manifest.id, webSdkRange: manifest.webSdk, parts: {} });
