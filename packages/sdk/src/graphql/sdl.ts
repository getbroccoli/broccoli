/**
 * Reads a module's SDL file with `readFile` (Node's `readFileSync`), resolved from the module's
 * `import.meta.url`; the build copies `.graphql` files next to the compiled code.
 */
export function readSdl(
  moduleUrl: string,
  path: string,
  readFile: (url: URL, encoding: "utf8") => string,
): string {
  return readFile(new URL(path, moduleUrl), "utf8");
}
