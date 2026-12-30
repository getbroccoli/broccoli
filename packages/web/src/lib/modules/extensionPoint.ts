import { notFound, useRouteContext } from "@tanstack/react-router";

import { sentenceCase } from "@/lib/sentenceCase";

/** A place modules extend, declared by the feature that hosts it; `src/modules.ts` adds the parts at page load. */
export function extensionPoint<Part>(name: string) {
  const added: { moduleId: string; part: Part }[] = [];
  const partsOf = (enabledModules: ReadonlySet<string>): Part[] =>
    added.filter(({ moduleId }) => enabledModules.has(moduleId)).map(({ part }) => part);
  const moduleOf = (part: Part): string => added.find((each) => each.part === part)!.moduleId;
  return {
    /** Adds a module's part, once per module. */
    add(moduleId: string, part: Part): void {
      if (added.some((each) => each.moduleId === moduleId)) {
        throw new Error(`The module ${moduleId} is added to ${name} twice`);
      }
      added.push({ moduleId, part });
    },
    /** The parts of the modules the build runs, in the order added. */
    partsOf,
    /** `partsOf` the modules the build runs, for a component; a hook. */
    useParts: (): Part[] => partsOf(useRouteContext({ from: "__root__" }).enabledModules),
    /** Every module's part, run or not: what a module wrote stays readable. */
    allParts: (): Part[] => added.map(({ part }) => part),
    /** The module that added the part, for the log. */
    moduleOf,
    /** The same module in words, without its scope: `acme.fleetVans` reads Fleet vans. */
    moduleNameOf: (part: Part): string => sentenceCase(moduleOf(part).split(".").at(-1)!),
  };
}

/** For a route's `beforeLoad`: a page of a module the build leaves out is not found. */
export function requireModule(enabledModules: ReadonlySet<string>, id: string): void {
  if (!enabledModules.has(id)) {
    throw notFound();
  }
}
