import { fileURLToPath } from "node:url";

import type { Types } from "@graphql-codegen/plugin-helpers";

/**
 * Codegen outputs written to `folder`: the typed documents of the config's `documents`, as the
 * app, the web SDK and each module generate them, so all read the API's types the same way.
 */
export function documentsOutput(folder: `${string}/`): Types.Config["generates"] {
  return {
    [folder]: {
      preset: "client",
      // Apollo Client's data masking replaces the preset's fragment masking.
      presetConfig: { fragmentMasking: false },
      config: {
        ...TYPES_CONFIG,
        customDirectives: { apolloUnmask: true },
        inlineFragmentTypes: "mask",
      },
    },
  };
}

/** A codegen output at `path` with every type of the schema, also those no document selects. */
export function schemaTypesOutput(path: `${string}.ts`): Types.Config["generates"] {
  return { [path]: { plugins: ["typescript"], config: TYPES_CONFIG } };
}

/**
 * Codegen outputs written to `folder`: the config schema's possible types, namespace merge
 * policies and connection types, which the app composes into its Apollo cache.
 */
export function cacheOutputs(folder: `${string}/`): Types.Config["generates"] {
  return {
    [`${folder}possible-types.ts`]: { plugins: ["fragment-matcher"] },
    [`${folder}type-policies.ts`]: { plugins: [TYPE_POLICIES_PLUGIN] },
  };
}

const TYPES_CONFIG = {
  useTypeImports: true,
  enumsAsTypes: true,
  strictScalars: true,
  // Dates stay strings on the web; see docs/architecture.md §8.
  scalars: { Date: "string", DateTime: "string", JSON: "unknown" },
};

// Source checks the TypeScript sibling; the published build checks the JavaScript sibling.
const pluginExtension = import.meta.url.endsWith(".ts") ? "ts" : "js";
const TYPE_POLICIES_PLUGIN = fileURLToPath(
  new URL(`typePolicies.${pluginExtension}`, import.meta.url),
);
