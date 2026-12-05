import { subscribe } from "node:diagnostics_channel";
import { appendFileSync, writeFileSync } from "node:fs";

// The test child records received cookie names only, in its private run folder.
writeFileSync("browser-requests", "");
subscribe("http.server.request.start", ({ request }) => {
  if (request.url === "/isolation-check.js" || request.url === "/api/graphql") {
    const names =
      request.headers.cookie?.split(";").map((pair) => pair.trim().split("=", 1)[0]) ?? [];
    appendFileSync("browser-requests", `${request.url} ${JSON.stringify(names)}\n`);
  }
});
