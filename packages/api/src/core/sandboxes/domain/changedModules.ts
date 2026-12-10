/** A module's package in a build. */
export interface ModuleDigest {
  module: string;
  digest: string;
}

/** The modules whose package `build` adds, changes or drops against live's. */
export function changedModules(
  live: readonly ModuleDigest[],
  build: readonly ModuleDigest[],
): string[] {
  const liveDigests = new Map(live.map(({ module, digest }) => [module, digest]));
  const built = new Set(build.map(({ module }) => module));
  return [
    ...build.filter(({ module, digest }) => liveDigests.get(module) !== digest),
    ...live.filter(({ module }) => !built.has(module)),
  ].map(({ module }) => module);
}
