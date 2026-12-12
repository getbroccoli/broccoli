import { createRequire } from "node:module";

import type { Plugin } from "vite";

/** The libraries a module package imports by name from the app, beside the web SDK. */
const SHARED_LIBRARIES = [
  "react",
  "react/jsx-runtime",
  "@apollo/client",
  "@apollo/client/react",
  "@tanstack/react-router",
];
/** Web SDK exports that are not browser code: a build tool, its manifest, changelog and theme. */
const BUILD_ONLY_EXPORTS = new Set([
  "./CHANGELOG.md",
  "./codegen",
  "./package.json",
  "./styles.css",
]);
const ID_PREFIX = "\0broccoli-shared:";
const INPUT_PREFIX = "broccoli-shared:";

/** Every specifier the app shares with module packages: the libraries, then the web SDK's browser entries. */
export function sharedSpecifiers(webSdkExports: Record<string, unknown>): string[] {
  const webSdk = Object.keys(webSdkExports)
    .filter((subpath) => !BUILD_ONLY_EXPORTS.has(subpath))
    .map((subpath) => `@getbroccoli/web-sdk${subpath.slice(1)}`);
  return [...SHARED_LIBRARIES, ...webSdk];
}

/** The id of the entry that re-exports a shared specifier, so packages get the app's own instance. */
export function sharedModuleId(specifier: string): string {
  return `${ID_PREFIX}${specifier}`;
}

/** The import map naming, for each shared specifier, the built file that re-exports it. */
export function importMapOf(
  chunks: readonly { facadeModuleId: string | null; fileName: string }[],
): { imports: Record<string, string> } {
  const entries = chunks.flatMap(({ facadeModuleId, fileName }) =>
    facadeModuleId?.startsWith(ID_PREFIX)
      ? [[facadeModuleId.slice(ID_PREFIX.length), `/${fileName}`] as const]
      : [],
  );
  // Sorted, so the same build gives the same map and the same CSP hash.
  return { imports: Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b))) };
}

/**
 * Builds one re-export entry per shared specifier and writes the import map into `index.html`,
 * so a module package's `import "react"` gets the app's own React. Development serves no packages.
 */
export function sharedLibraries(): Plugin {
  const require = createRequire(import.meta.url);
  const { exports } = require("@getbroccoli/web-sdk/package.json") as {
    exports: Record<string, unknown>;
  };
  const specifiers = sharedSpecifiers(exports);
  return {
    name: "broccoli-shared-libraries",
    apply: "build",
    config: () => ({
      build: {
        rolldownOptions: {
          input: {
            index: "index.html",
            ...Object.fromEntries(
              specifiers.map((specifier) => [
                `shared-${specifier.replace(/\W+/g, "-")}`,
                `${INPUT_PREFIX}${specifier}`,
              ]),
            ),
          },
          preserveEntrySignatures: "exports-only",
        },
      },
    }),
    resolveId: (id) => (id.startsWith(INPUT_PREFIX) ? `\0${id}` : undefined),
    async load(id) {
      if (!id.startsWith(ID_PREFIX)) return undefined;
      const specifier = id.slice(ID_PREFIX.length);
      const resolved = await this.resolve(specifier);
      if (!resolved) throw new Error(`The shared library ${specifier} does not resolve.`);
      const { inputFormat, exports: names } = await this.load({ id: resolved.id });
      const quoted = JSON.stringify(specifier);
      if (inputFormat === "cjs") {
        // CommonJS names its exports only when it runs; these are the app's own fixed libraries.
        const cjsNames = Object.keys(require(resolved.id) as object)
          .filter((name) => /^[A-Za-z_$][\w$]*$/.test(name) && name !== "default")
          .sort();
        return `export { ${cjsNames.join(", ")} } from ${quoted};\nexport { default } from ${quoted};`;
      }
      const defaultExport = names.includes("default") ? `\nexport { default } from ${quoted};` : "";
      return `export * from ${quoted};${defaultExport}`;
    },
    transformIndexHtml: {
      order: "post",
      handler: (_html, { bundle = {} }) => [
        {
          tag: "script",
          attrs: { type: "importmap" },
          children: JSON.stringify(
            importMapOf(
              Object.values(bundle).flatMap((output) => (output.type === "chunk" ? [output] : [])),
            ),
          ),
          injectTo: "head-prepend",
        },
      ],
    },
  };
}
