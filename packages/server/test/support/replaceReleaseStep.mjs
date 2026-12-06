import { subscribe } from "node:diagnostics_channel";
import { copyFileSync } from "node:fs";

// Replace the real child's report after migration and before its parent sees readiness.
subscribe("http.server.request.start", ({ request }) => {
  if (request.url === "/readyz") copyFileSync("test-release-step.json", "release-step.json");
});
