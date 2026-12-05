import { defineWebModule } from "@broccoli/web-sdk/module";
import { lazyRouteComponent } from "@broccoli/web-sdk/router";

// eslint-disable-next-line boundaries/no-unknown-dependencies -- the package's own manifest, outside its source folders.
import manifest from "../broccoli-module.json" with { type: "json" };

/** Fleet's web entry: its trucks page, opened from the app menu; its other screens are its manual processes' pages. */
export default defineWebModule({
  id: manifest.id,
  webSdkRange: manifest.webSdk,
  parts: { appMenu: [{ to: "/fleet", label: "Fleet" }] },
  pages: [
    {
      frame: "app",
      path: "/fleet",
      // A chunk of its own, loaded beside the entry when the page opens.
      component: lazyRouteComponent(() => import("./FleetPage"), "FleetPage"),
    },
  ],
});
