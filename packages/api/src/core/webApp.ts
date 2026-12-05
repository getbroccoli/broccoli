import { readFileSync } from "node:fs";
import { join, posix, resolve } from "node:path";

import express from "express";

import type { ModulePackageWeb } from "./moduleManifest";
import { withPackageWeb } from "./modulePackageWeb";

/** The built web app's folder and its `index.html`. */
export interface WebShell {
  root: string;
  indexHtml: string;
}

export function readWebShell(webDir: string): WebShell {
  // `resolve` lets the folder be relative and sit inside hidden parent folders.
  const root = resolve(webDir);
  // Read once, so a page link costs no file system access.
  return { root, indexHtml: readFileSync(join(root, "index.html"), "utf8") };
}

/**
 * Serves the built web app; other GET paths outside `/api` get `index.html` so router links load.
 * With module packages, every page gets the shell that names their web files.
 */
export function webAppRouter(
  { root, indexHtml }: WebShell,
  packageWeb: readonly ModulePackageWeb[],
): express.Router {
  const shell = withPackageWeb(indexHtml, packageWeb);
  const router = express.Router();
  if (packageWeb.length > 0) {
    const files = express.static(root, { index: false });
    // Static files would send `index.html` without the packages, also at an alias like `/%69ndex.html`.
    router.use((request, response, next) => {
      if (READ_METHODS.has(request.method) && namesShell(request.path)) {
        response.type("html").send(shell);
      } else {
        files(request, response, next);
      }
    });
  } else {
    router.use(express.static(root));
  }
  // API paths never get the web app, so an unknown one answers 404.
  router.use("/api", (_request, _response, next) => next("router"));
  return router.get("/{*path}", (_request, response) => {
    response.type("html").send(shell);
  });
}

/** Whether a request path, decoded and normalized as static serving does, names the shell. */
function namesShell(path: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return false;
  }
  return SHELL_PATHS.has(posix.normalize(decoded));
}

const SHELL_PATHS = new Set(["/", "/index.html"]);
const READ_METHODS = new Set(["GET", "HEAD"]);
