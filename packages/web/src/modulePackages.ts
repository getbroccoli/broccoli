import type { WebModuleDefinition } from "@getbroccoli/web-sdk/module";
import { z } from "zod";

import { leaveOutWebModule } from "@/lib/modules";

/** A module package's web files, as the server names them in the shell's startup metadata. */
export type ModulePackage = z.infer<typeof metadataSchema>[number];

const METADATA_SELECTOR = 'meta[name="broccoli-module-packages"]';
// Same origin, under the server's vetted package files only.
const packageUrl = z.string().startsWith("/module-packages/");
const metadataSchema = z.array(
  z.object({
    id: z.string().min(1),
    version: z.string().min(1),
    entry: packageUrl,
    stylesheet: packageUrl.optional(),
  }),
);

/**
 * The web modules of the packages this start selected, each with its stylesheet applied; without
 * the shell's metadata, none, and nothing is requested.
 */
export function loadPackagedWebModules(): Promise<WebModuleDefinition[]> {
  return loadModulePackages(readModulePackages(), {
    // The app's only runtime import of module code, from a URL the server vetted.
    importEntry: (url) => import(/* @vite-ignore */ url),
    addStylesheet,
  });
}

/** The packages the shell's metadata names, in its order; none without the element. */
export function readModulePackages(): ModulePackage[] {
  const content = document.querySelector(METADATA_SELECTOR)?.getAttribute("content") ?? null;
  return parseModulePackages(content);
}

/** The packages the shell's metadata names, in its order; `null` when the shell has none. */
export function parseModulePackages(content: string | null): ModulePackage[] {
  if (content === null) return [];
  try {
    return metadataSchema.parse(JSON.parse(content));
  } catch {
    throw new Error("The module package metadata is invalid.");
  }
}

/** Adds each package's stylesheet, then imports its entry, in order; leaves out a package that fails. */
export async function loadModulePackages(
  packages: readonly ModulePackage[],
  {
    importEntry,
    addStylesheet,
  }: {
    importEntry: (url: string) => Promise<unknown>;
    addStylesheet: (url: string) => Promise<void>;
  },
): Promise<WebModuleDefinition[]> {
  const definitions: WebModuleDefinition[] = [];
  for (const { id, entry, stylesheet } of packages) {
    try {
      if (stylesheet !== undefined) await addStylesheet(stylesheet);
      definitions.push(webModuleOf(id, await importEntry(entry)));
    } catch (error) {
      leaveOutWebModule(id, error);
    }
  }
  return definitions;
}

function webModuleOf(id: string, entry: unknown): WebModuleDefinition {
  const definition = z
    .looseObject({
      default: z.looseObject({
        id: z.literal(id),
        webSdkRange: z.string(),
        parts: z.looseObject({}),
        pages: z.array(z.looseObject({})).optional(),
        cache: z
          .looseObject({
            possibleTypes: z.record(z.string(), z.array(z.string())),
            typePolicies: z.looseObject({}),
            connectionTypes: z.array(z.string()),
          })
          .optional(),
      }),
    })
    .safeParse(entry);
  if (!definition.success)
    throw new Error(`The module package ${id} has no valid web module of that id.`);
  // Checked in shape only; composeWebModules checks the parts and pages.
  return definition.data.default as WebModuleDefinition;
}

function addStylesheet(href: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href });
    link.addEventListener("load", () => resolve());
    link.addEventListener("error", () =>
      reject(new Error(`The module stylesheet ${href} did not load.`)),
    );
    document.head.append(link);
  });
}
