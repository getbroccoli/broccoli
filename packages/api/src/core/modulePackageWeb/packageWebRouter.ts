import { resolve } from "node:path";

import express from "express";

import type { ModulePackageWeb } from "../moduleManifest";
import { PACKAGE_WEB_PREFIX, parsePackageWebPath } from "./packageWebUrl";

const READ_METHODS = new Set(["GET", "HEAD"]);
const CONTENT_TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

/**
 * Serves the `.js` and `.css` files the loader accepted under each loaded package's `web/`, at
 * their digest URL; any other path under `/module-packages/` is a plain 404, never the web app.
 */
export function packageWebRouter(packages: readonly ModulePackageWeb[]): express.RequestHandler {
  // The file to read always comes from the vetted list, never from the request.
  const files = new Map(
    packages.flatMap(({ web: { digest, folder, files } }) =>
      // Absolute, as `sendFile` needs, even when the data folder is relative.
      files.map((path) => [`${digest} ${path}`, resolve(folder, path)] as const),
    ),
  );
  // A prefix check, not a route pattern: Express would refuse a malformed escape with its own page.
  return (request, response, next) => {
    if (!isPackageWebPath(request.path)) {
      next();
      return;
    }
    const named = READ_METHODS.has(request.method) ? parsePackageWebPath(request.path) : undefined;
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
  };
}

function isPackageWebPath(path: string): boolean {
  return path === PACKAGE_WEB_PREFIX.slice(0, -1) || path.startsWith(PACKAGE_WEB_PREFIX);
}
