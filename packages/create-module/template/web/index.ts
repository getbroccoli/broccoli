import { defineWebModule } from "@getbroccoli/web-sdk/module";

import manifest from "../broccoli-module.json" with { type: "json" };

/** Parking's web entry. Its pages are app pages on the server; add React pages here only for a screen they can't show. */
export default defineWebModule({ id: manifest.id, webSdkRange: manifest.webSdk, parts: {} });
