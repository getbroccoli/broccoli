import { join } from "node:path";

import express from "express";

import type { ModulePackageWeb } from "../moduleManifest";
import { parsePackageWebPath } from "./packageWebUrl";

const CONTENT_TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

/**
 * Serves the `.js` and `.css` files the loader accepted under each loaded package's `web/`, at
 * their digest URL; any other path under `/module-packages/` is a plain 404, never the web app.
 */
export function packageWebRouter(packages: readonly ModulePackageWeb[]): express.Router {
  // The file to read always comes from the vetted list, never from the request.
  const files = new Map(
    packages.flatMap(({ web: { digest, folder, files } }) =>
      files.map((path) => [`${digest} ${path}`, join(folder, path)] as const),
    ),
  );
  const router = express.Router();
  router.get("/module-packages/{*path}", (request, response) => {
    const named = parsePackageWebPath(request.path);
    const file = named && files.get(`${named.digest} ${named.path}`);
    if (!named || file === undefined) {
      response.status(404).type("text").send("Not found");
      return;
    }
    response
      .set({
        "Content-Type": CONTENT_TYPES[named.path.slice(named.path.lastIndexOf("."))],
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      })
      .sendFile(file, { dotfiles: "allow" });
  });
  router.all("/module-packages/{*path}", (_request, response) => {
    response.status(404).type("text").send("Not found");
  });
  return router;
}
