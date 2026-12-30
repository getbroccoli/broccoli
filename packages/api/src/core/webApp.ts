import { readFileSync } from "node:fs";
import { join, posix, resolve, sep } from "node:path";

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
 * With module packages, every page gets the shell that names their web files; in a sandbox, the
 * shell that sets zod's configuration first.
 */
export function webAppRouter(
  { root, indexHtml }: WebShell,
  packageWeb: readonly ModulePackageWeb[],
  sandbox = false,
): express.Router {
  const shell = withPackageWeb(
    sandbox ? indexHtml.replace("</head>", SANDBOX_HEAD_END) : indexHtml,
    packageWeb,
  );
  const router = express.Router();
  const setHeaders = keepHashedFiles(root);
  if (shell !== indexHtml) {
    const files = express.static(root, { index: false, setHeaders });
    // Static files would send `index.html` without the packages, also at an alias like `/%69ndex.html`.
    router.use((request, response, next) => {
      if (READ_METHODS.has(request.method) && namesShell(request.path)) {
        response.type("html").send(shell);
      } else {
        files(request, response, next);
      }
    });
  } else {
    router.use(express.static(root, { setHeaders }));
  }
  // API paths never get the web app, so an unknown one answers 404.
  router.use("/api", (_request, _response, next) => next("router"));
  // A page left open across an update asks for the old build's files: only a 404, not the shell,
  // tells every browser that they are gone, and the router then loads the page afresh.
  router.get(BUILT_FILE, (_request, response) => {
    response.sendStatus(404);
  });
  return router.get("/{*path}", (_request, response) => {
    response.type("html").send(shell);
  });
}

/** Lets browsers keep the files under `assets/` for a year: a new build gives them new names. */
function keepHashedFiles(root: string) {
  const hashedFiles = join(root, "assets") + sep;
  return (response: express.Response, path: string) => {
    if (path.startsWith(hashedFiles)) {
      response.set("Cache-Control", "public, max-age=31536000, immutable");
    }
  };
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

// The sandbox's page policy allows no eval, which zod would otherwise probe for while the app loads.
const SANDBOX_HEAD_END =
  '<meta name="broccoli-sandbox"><script src="/zod-config.js"></script></head>';
/** A file of the build, by the hash in its name: a module may have pages under `/assets/` too. */
const BUILT_FILE = /^\/assets\/[^/]+-[\w-]{8}\.\w+$/;
const SHELL_PATHS = new Set(["/", "/index.html"]);
const READ_METHODS = new Set(["GET", "HEAD"]);
