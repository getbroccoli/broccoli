import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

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
    // Before the static files, which would send `index.html` without the packages.
    router.get(["/", "/index.html"], (_request, response) => {
      response.type("html").send(shell);
    });
  }
  router.use(express.static(root, packageWeb.length > 0 ? { index: false } : {}));
  // API paths never get the web app, so an unknown one answers 404.
  router.use("/api", (_request, _response, next) => next("router"));
  return router.get("/{*path}", (_request, response) => {
    response.type("html").send(shell);
  });
}
