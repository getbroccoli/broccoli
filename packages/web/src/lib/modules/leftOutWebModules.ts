const leftOut = new Set<string>();

/** Runs the app without a packaged module's screens, as one faulty module must not stop the rest. */
export function leaveOutWebModule(id: string, error: unknown): void {
  leftOut.add(id);
  console.error("Web module left out", id, error);
}

/** Whether this page load runs without the module's screens, though the server may run the module. */
export function isWebModuleLeftOut(id: string): boolean {
  return leftOut.has(id);
}
