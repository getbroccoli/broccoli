import { defineWebModule } from "@getbroccoli/web-sdk/module";
import { lazyRouteComponent } from "@getbroccoli/web-sdk/router";

// eslint-disable-next-line boundaries/no-unknown-dependencies -- the package's own manifest, outside its source folders.
import manifest from "../broccoli-module.json" with { type: "json" };

/** The module's package-only route exercises lazy loading in the app. */
export default defineWebModule({
  id: manifest.id,
  webSdkRange: manifest.webSdk,
  parts: { appMenu: [{ to: "/example", label: "Example module" }] },
  pages: [
    {
      frame: "app",
      path: "/example",
      // A chunk of its own, loaded beside the entry when the page opens.
      component: lazyRouteComponent(() => import("./ExamplePage"), "ExamplePage"),
    },
  ],
});
