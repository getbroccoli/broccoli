import type { WebModuleDefinition } from "@getbroccoli/web-sdk/module";
import { isValidElement } from "react";
import { z } from "zod";

import { isWebModuleLeftOut, leaveOutWebModule } from "@/lib/modules";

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

/** Takes away the stylesheets of the packages left out, which would still style the app. */
export function removeLeftOutStylesheets(): void {
  for (const link of document.querySelectorAll<HTMLLinkElement>("link[data-web-module]")) {
    if (isWebModuleLeftOut(link.dataset["webModule"]!)) link.remove();
  }
}

/**
 * Loads the packages together, each entry after its own stylesheet, and answers them in their
 * order; leaves out a package that fails or takes too long, as the app opens only after this.
 */
export async function loadModulePackages(
  packages: readonly ModulePackage[],
  {
    importEntry,
    addStylesheet,
  }: {
    importEntry: (url: string) => Promise<unknown>;
    addStylesheet: (url: string, id: string) => Promise<void>;
  },
): Promise<WebModuleDefinition[]> {
  const load = async ({ id, entry, stylesheet }: ModulePackage) => {
    if (stylesheet !== undefined) await addStylesheet(stylesheet, id);
    return webModuleOf(id, await importEntry(entry));
  };
  const definitions = await Promise.all(
    packages.map((each) =>
      Promise.race([load(each), loadTimeout(each.id)]).catch((error: unknown) => {
        leaveOutWebModule(each.id, error);
        return null;
      }),
    ),
  );
  return definitions.filter((definition) => definition !== null);
}

/** Long enough for a slow phone connection, as nobody sees the app until it passes. */
const LOAD_TIMEOUT_MS = 30_000;

function loadTimeout(id: string): Promise<never> {
  return new Promise((_, reject) => {
    setTimeout(
      () => reject(new Error(`The module package ${id} took too long to load.`)),
      LOAD_TIMEOUT_MS,
    );
  });
}

/** A component, or none; React components may be objects, as a rendered element is. */
const iconSchema = z.custom(
  (value) =>
    value == null ||
    typeof value === "function" ||
    (typeof value === "object" && "$$typeof" in value && !isValidElement(value)),
);
const functionSchema = z.custom((value) => typeof value === "function");

// The parts every page reads, and the cache settings Apollo takes at start, so a fault in them
// would stop the whole app; composeWebModules checks the other parts and the pages.
const menuSchema = z.array(
  z.looseObject({ to: z.string(), label: z.string(), icon: iconSchema.optional() }),
);
const partsSchema = z.looseObject({
  appMenu: menuSchema.optional(),
  settingsMenu: menuSchema.optional(),
  setup: z
    .looseObject({
      page: z.looseObject({ id: z.string(), title: z.string(), path: z.string() }),
      finishInput: functionSchema,
      forget: functionSchema,
    })
    .optional(),
});
const cacheSchema = z.looseObject({
  possibleTypes: z.record(z.string(), z.array(z.string().regex(/^\w+$/))),
  typePolicies: z.record(z.string(), z.looseObject({})),
  connectionTypes: z.array(z.string()),
});

function webModuleOf(id: string, entry: unknown): WebModuleDefinition {
  const definition = z
    .looseObject({
      default: z.looseObject({
        id: z.literal(id),
        webSdkRange: z.string(),
        parts: partsSchema,
        pages: z.array(z.looseObject({})).optional(),
        cache: cacheSchema.optional(),
      }),
    })
    .safeParse(entry);
  if (!definition.success)
    throw new Error(`The module package ${id} has no valid web module of that id.`);
  // The module's own object: zod's result is a copy.
  return (entry as { default: WebModuleDefinition }).default;
}

function addStylesheet(href: string, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href });
    link.dataset["webModule"] = id;
    link.addEventListener("load", () => resolve());
    link.addEventListener("error", () =>
      reject(new Error(`The module stylesheet ${href} did not load.`)),
    );
    document.head.append(link);
  });
}
